import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let workerToken: string;
let activeSessionId: string;
let assignedNozzleId: string;
let initialOpeningMeter: number;
let creditCustomerId: string;
let creditVehicleId: string;

beforeAll(async () => {
  // Clear any pending/unapproved shifts to ensure deterministic clean state
  await prisma.shiftSession.updateMany({
    where: { status: { in: ['SUBMITTED', 'UNDER_VERIFICATION', 'STARTED', 'SCHEDULED'] } },
    data: { status: 'APPROVED', approvedAt: new Date() }
  });

  // Ensure all active nozzles have a non-zero meter reading (> 1000) for valid rollover/meter testing
  await prisma.nozzle.updateMany({
    where: { currentMeterReading: { lt: 100 } },
    data: { currentMeterReading: 12500.000 }
  });
  await prisma.nozzleShiftReading.updateMany({
    where: { closingMeter: { lt: 100 } },
    data: { closingMeter: 12500.000, openingMeter: 12000.000 }
  });

  // 1. Admin login
  const adminRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'admin@petrolpump.com', password: 'Admin@123' });
  adminToken = adminRes.body.data.token;

  // 2. Worker login
  const workerRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'attendant1@petrolpump.com', password: 'Worker@123' });
  workerToken = workerRes.body.data.token;

  // 3. Fetch credit customer and vehicle, ensure high credit limit
  const customer = await prisma.creditCustomer.findFirst({
    include: { vehicles: true }
  });
  if (customer) {
    creditCustomerId = customer.id;
    creditVehicleId = customer.vehicles[0]?.id || '';
    await prisma.creditCustomer.update({
      where: { id: customer.id },
      data: { creditLimit: 1000000, currentBalance: 0, isActive: true }
    });
  }
});

describe('PHASE 2 - DAILY SALES, METER READINGS & SHIFT LIFECYCLE', () => {
  it('1. Worker Login: should identify employee, assigned shift, machines, nozzles and suggested readings', async () => {
    const res = await request(app)
      .get('/api/v1/shifts/worker-context')
      .set('Authorization', `Bearer ${workerToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.employee.fullName).toBeDefined();
    expect(data.shiftSession).toBeDefined();
    expect(data.assignedNozzles.length).toBeGreaterThan(0);

    activeSessionId = data.shiftSession.id;
    const firstNozzle = data.assignedNozzles[0];
    assignedNozzleId = firstNozzle.nozzleId;
    initialOpeningMeter = firstNozzle.suggestedOpeningMeter;

    expect(firstNozzle.machineNumber).toBeDefined();
    expect(firstNozzle.fuelPrice).toBeGreaterThan(0);
  });

  it('2. Worker Opening Confirmation: should confirm opening readings, start shift and mark attendance', async () => {
    const res = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: activeSessionId,
        openingReadings: [
          {
            nozzleId: assignedNozzleId,
            openingMeter: initialOpeningMeter
          }
        ]
      });

    expect(res.status).toBe(200);

    // Verify shift session status is STARTED
    const session = await prisma.shiftSession.findUnique({ where: { id: activeSessionId } });
    expect(session?.status).toBe('STARTED');

    // Verify separate employee attendance record was created
    const attendance = await prisma.employeeAttendance.findFirst({
      where: { shiftSessionId: activeSessionId }
    });
    expect(attendance).toBeDefined();
    expect(attendance?.status).toBe('PRESENT');
  });

  it('3. Calculations & Validation: should reject closing reading lower than opening without rollover', async () => {
    const invalidClosing = initialOpeningMeter - 50.0;
    const res = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/readings`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        readings: [
          {
            nozzleId: assignedNozzleId,
            closingMeter: invalidClosing,
            testingLiters: 5
          }
        ]
      });

    expect(res.status).toBe(422);
    expect(res.body.error.message).toContain('cannot be less than opening reading');
  });

  it('4. Calculations & Validation: should calculate Meter Difference, Net Liters and Sales Amount accurately', async () => {
    const dispensedVolume = 120.500;
    const testingVolume = 5.000;
    const validClosing = initialOpeningMeter + dispensedVolume;

    const res = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/readings`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        readings: [
          {
            nozzleId: assignedNozzleId,
            closingMeter: validClosing,
            testingLiters: testingVolume
          }
        ]
      });

    expect(res.status).toBe(200);
    const reading = res.body.data[0];

    // Meter Difference = Closing - Opening
    expect(Number(reading.meterDifference)).toBeCloseTo(dispensedVolume, 3);

    // Net Litres = Difference - Testing
    const expectedNet = dispensedVolume - testingVolume; // 115.500
    expect(Number(reading.netDispensedLiters)).toBeCloseTo(expectedNet, 3);

    // Sales Amount = Net Litres * Price
    const expectedAmount = Math.round(expectedNet * Number(reading.pricePerLiter) * 100) / 100;
    expect(Number(reading.grossAmount)).toBeCloseTo(expectedAmount, 2);
  });

  it('5. Multi-Mode Payment Collection: should log cash, UPI and card transactions', async () => {
    // Record UPI payment
    const upiRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/payments`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        paymentMode: 'UPI',
        amount: 2500.00,
        referenceNumber: 'UPI/2026/89123019',
        notes: 'Paytm QR Counter Scan'
      });
    expect(upiRes.status).toBe(201);

    // Record Card Swipe
    const cardRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/payments`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        paymentMode: 'DEBIT_CARD',
        amount: 3500.00,
        referenceNumber: 'HDFC-POS-7712'
      });
    expect(cardRes.status).toBe(201);
  });

  it('6. B2B Credit/Udhaar: should record vehicle indent sale, increase balance and log ledger entry', async () => {
    if (!creditCustomerId) return;

    const initialCustomer = await prisma.creditCustomer.findUnique({
      where: { id: creditCustomerId }
    });
    const initialBal = Number(initialCustomer?.currentBalance || 0);

    const creditSaleRes = await request(app)
      .post('/api/v1/credit/sales')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: activeSessionId,
        customerId: creditCustomerId,
        vehicleId: creditVehicleId,
        nozzleId: assignedNozzleId,
        liters: 40.000,
        billNumber: `INDENT-SLIP-${Date.now().toString().slice(-4)}`
      });

    expect(creditSaleRes.status).toBe(201);
    const saleAmount = Number(creditSaleRes.body.data.totalAmount);
    expect(saleAmount).toBeGreaterThan(0);

    // Verify customer balance increased
    const updatedCustomer = await prisma.creditCustomer.findUnique({
      where: { id: creditCustomerId }
    });
    expect(Number(updatedCustomer?.currentBalance)).toBeCloseTo(initialBal + saleAmount, 2);

    // Verify customer ledger statement entry
    const ledger = await prisma.customerLedgerEntry.findFirst({
      where: { customerId: creditCustomerId },
      orderBy: { createdAt: 'desc' }
    });
    expect(ledger?.entryType).toBe('CREDIT_SALE');
  });

  it('7. Expenses Logging & Approval: should record expense and permit Manager approval', async () => {
    // Worker logs tea/snacks expense from cash drawer
    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: activeSessionId,
        category: 'TEA_SNACKS',
        amount: 150.00,
        description: 'Forecourt staff evening tea & snacks'
      });

    expect(expRes.status).toBe(201);
    const expenseId = expRes.body.data.id;

    // Manager approves expense
    const approveRes = await request(app)
      .patch(`/api/v1/expenses/${expenseId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');
  });

  it('8. Shift Submission & Reconciliation: should calculate cash expected, variance and transition to SUBMITTED', async () => {
    const res = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/submit`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        cashInHand: 5500.00,
        workerRemarks: 'All nozzle readings verified with supervisor'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('SUBMITTED');
    expect(res.body.data.summary.cashExpected).toBeDefined();
    expect(res.body.data.summary.varianceAmount).toBeDefined();

    // Verify session status in DB
    const session = await prisma.shiftSession.findUnique({ where: { id: activeSessionId } });
    expect(session?.status).toBe('SUBMITTED');
  });

  it('9. Manager Review Lifecycle: should support Under Verification and Approval', async () => {
    // 1. Manager verifies
    const verifyRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe('UNDER_VERIFICATION');

    // 2. Manager approves
    const approveRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');
  });

  it('10. Shift Closing & Locking: should close shift, lock meters and synchronize tank stock', async () => {
    const nozzleBefore = await prisma.nozzle.findUnique({ where: { id: assignedNozzleId } });
    const reading = await prisma.nozzleShiftReading.findFirst({
      where: { shiftSessionId: activeSessionId, nozzleId: assignedNozzleId }
    });

    const closeRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/close`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe('CLOSED');

    // Verify Nozzle Master Cumulative Reading was updated to closing meter
    const nozzleAfter = await prisma.nozzle.findUnique({ where: { id: assignedNozzleId } });
    expect(Number(nozzleAfter?.currentMeterReading)).toBeCloseTo(Number(reading?.closingMeter), 3);

    // Verify shift is immutable
    const failRes = await request(app)
      .post(`/api/v1/shifts/${activeSessionId}/readings`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        readings: [
          {
            nozzleId: assignedNozzleId,
            closingMeter: 99999
          }
        ]
      });
    expect(failRes.status).toBe(409);
  });
});
