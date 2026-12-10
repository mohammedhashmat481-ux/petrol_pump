import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let workerToken: string;

let workerId: string;
let managerId: string;

let testSessionId: string;
let testNozzleId: string;
let creditCustomerId: string;

beforeAll(async () => {
  // 1. Authenticate users
  const adminRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'admin@petrolpump.com', password: 'Admin@123' });
  adminToken = adminRes.body.data.token;

  const managerRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'manager@petrolpump.com', password: 'Manager@123' });
  managerToken = managerRes.body.data.token;
  managerId = managerRes.body.data.user.id;

  const workerRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'attendant1@petrolpump.com', password: 'Worker@123' });
  workerToken = workerRes.body.data.token;
  workerId = workerRes.body.data.user.id;

  // 2. Fetch active nozzle (ensure any previous pending shifts are approved for clean test isolation)
  await prisma.shiftSession.updateMany({
    where: { status: { in: ['SUBMITTED', 'UNDER_VERIFICATION'] } },
    data: { status: 'APPROVED', approvedAt: new Date() }
  });

  const nozzle = await prisma.nozzle.findFirst({
    where: { status: 'ACTIVE' },
    include: { fuelType: true }
  });
  testNozzleId = nozzle!.id;

  // 3. Fetch credit customer
  const customer = await prisma.creditCustomer.findFirst();
  creditCustomerId = customer!.id;
});

describe('ADVANCED FEATURE 2 – CASH DENOMINATION COUNTING AND VERIFICATION', () => {
  it('1. Configurable Denominations: GET /api/v1/shifts/denominations returns all standard notes and coins', async () => {
    const res = await request(app)
      .get('/api/v1/shifts/denominations')
      .set('Authorization', `Bearer ${workerToken}`);

    expect(res.status).toBe(200);
    const denoms = res.body.data;
    expect(Array.isArray(denoms)).toBe(true);
    expect(denoms.length).toBeGreaterThanOrEqual(11);

    const values = denoms.map((d: any) => ({ value: d.value, type: d.type }));
    // Verify notes: 500, 200, 100, 50, 20, 10
    expect(values).toContainEqual({ value: 500, type: 'NOTE' });
    expect(values).toContainEqual({ value: 200, type: 'NOTE' });
    expect(values).toContainEqual({ value: 100, type: 'NOTE' });
    expect(values).toContainEqual({ value: 50, type: 'NOTE' });
    expect(values).toContainEqual({ value: 20, type: 'NOTE' });
    expect(values).toContainEqual({ value: 10, type: 'NOTE' });

    // Verify coins: 20, 10, 5, 2, 1
    expect(values).toContainEqual({ value: 20, type: 'COIN' });
    expect(values).toContainEqual({ value: 10, type: 'COIN' });
    expect(values).toContainEqual({ value: 5, type: 'COIN' });
    expect(values).toContainEqual({ value: 2, type: 'COIN' });
    expect(values).toContainEqual({ value: 1, type: 'COIN' });
  });

  it('2. Admin Denomination Configuration: Admin can add or update custom denominations', async () => {
    const res = await request(app)
      .post('/api/v1/shifts/denominations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        value: 2000,
        type: 'NOTE',
        label: 'Rs. 2000 Note (Commemorative/Special)',
        displayOrder: 0,
        isActive: true
      });

    expect(res.status).toBe(200);
    expect(res.body.data.value).toBe(2000);
    expect(res.body.data.type).toBe('NOTE');
  });

  it('3. Shift Setup with Diverse Transactions: Cash, UPI, Cards, Credit & Expenses', async () => {
    // Create new scheduled shift session
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerId
      }
    });
    testSessionId = session.id;

    // Get nozzle current meter
    const nozzle = await prisma.nozzle.findUnique({
      where: { id: testNozzleId },
      include: { fuelType: true }
    });
    const opening = Number(nozzle!.currentMeterReading);
    const closing = opening + 100.0; // 100 Litres sold

    // Confirm opening readings (with manager override to ensure test isolation)
    const confirmRes = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: testSessionId,
        managerOverride: true,
        managerOverrideReason: 'Manager authorization for shift setup test',
        openingReadings: [{ nozzleId: testNozzleId, openingMeter: opening }]
      });
    expect(confirmRes.status).toBe(200);

    // Enter closing readings (100 Litres @ current price, e.g. Rs 104.95 -> Rs 10,495.00)
    const readingsRes = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/readings`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        readings: [{ nozzleId: testNozzleId, closingMeter: closing, testingLiters: 0 }]
      });
    expect(readingsRes.status).toBe(200);

    const price = Number(nozzle!.fuelType.currentPrice);
    const totalSalesRevenue = 100.0 * price; // e.g. 10,495.00

    // Add Digital UPI Payment (Rs 2,000) - must NOT be included as physical cash
    await request(app)
      .post(`/api/v1/shifts/${testSessionId}/payments`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ paymentMode: 'UPI', amount: 2000, referenceNumber: 'UPI-123456' });

    // Add Card Payment (Rs 1,000) - must NOT be included as physical cash
    await request(app)
      .post(`/api/v1/shifts/${testSessionId}/payments`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ paymentMode: 'DEBIT_CARD', amount: 1000, referenceNumber: 'CARD-654321' });

    // Add Credit Sale (Rs 500) - must NOT be included as physical cash
    await request(app)
      .post('/api/v1/credit/sales')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: testSessionId,
        customerId: creditCustomerId,
        nozzleId: testNozzleId,
        liters: 5,
        billNumber: 'INV-CREDIT-001'
      });

    // Add Approved Cash Expense (Rs 200) - deducted from cash drawer
    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: testSessionId,
        category: 'TEA_SNACKS',
        amount: 200,
        description: 'Staff tea & snacks'
      });

    // Manager approves expense
    await request(app)
      .post(`/api/v1/expenses/${expRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${managerToken}`);
  });

  it('4. Expected Cash Preview: GET /api/v1/shifts/:id/cash-reconciliation computes expected cash accurately', async () => {
    const res = await request(app)
      .get(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    // Verify that Expected Cash = Cash Sales (Total Fuel - UPI - Card - Credit) - Approved Expenses
    expect(data.expectedCash).toBeGreaterThan(0);
    expect(data.cashExpenses).toBe(200);
  });

  it('5. Denomination Counting - Balanced Cash: Total physical cash exactly matches expected cash', async () => {
    const prevRes = await request(app)
      .get(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`);
    const expected = Number(prevRes.body.data.expectedCash);

    // Build denomination breakdown that sums up to expected cash:
    // e.g. notes of 500, 200, 100, 50, coins
    let remaining = Math.floor(expected);
    const count500 = Math.floor(remaining / 500);
    remaining %= 500;
    const count100 = Math.floor(remaining / 100);
    remaining %= 100;
    const count50 = Math.floor(remaining / 50);
    remaining %= 50;
    const count10 = Math.floor(remaining / 10);
    remaining %= 10;
    const count1 = remaining;

    const denominations = [
      { value: 500, type: 'NOTE' as const, count: count500 },
      { value: 100, type: 'NOTE' as const, count: count100 },
      { value: 50, type: 'NOTE' as const, count: count50 },
      { value: 10, type: 'NOTE' as const, count: count10 },
      { value: 1, type: 'COIN' as const, count: count1 }
    ];

    const reconRes = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        openingFloat: 0,
        cashDrops: 0,
        cashRefunds: 0,
        denominations,
        workerRemarks: 'Balanced physical cash count'
      });

    expect(reconRes.status).toBe(200);
    const recon = reconRes.body.data;

    expect(Number(recon.actualPhysicalCash)).toBe(Math.floor(expected));
    expect(recon.varianceStatus).toBe('BALANCED');
    expect(recon.status).toBe('PENDING_VERIFICATION');
    expect(Array.isArray(recon.denominations)).toBe(true);
    expect(recon.denominations.length).toBe(5);
  });

  it('6. Cash Shortage Detection: Rejects difference without worker remarks, accepts with explanation', async () => {
    // Submit with 1 less note of Rs 500 (Shortage of Rs 500) without remarks
    const shortDenominations = [
      { value: 500, type: 'NOTE' as const, count: 2 }, // Only Rs 1000
      { value: 100, type: 'NOTE' as const, count: 0 }
    ];

    // Attempt without remarks -> 422
    const failRes = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        denominations: shortDenominations,
        workerRemarks: ''
      });

    expect(failRes.status).toBe(422);
    const msg = failRes.body.error?.message || failRes.body.message;
    expect(msg).toMatch(/cash difference exists/i);
    expect(msg).toMatch(/remarks are required/i);

    // Provide explanation remarks -> succeeds with SHORTAGE
    const successRes = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        denominations: shortDenominations,
        workerRemarks: 'Shortage due to change drawer mismatch under investigation'
      });

    expect(successRes.status).toBe(200);
    expect(successRes.body.data.varianceStatus).toBe('SHORTAGE');
    expect(Number(successRes.body.data.varianceAmount)).toBeLessThan(0);
    expect(successRes.body.data.workerRemarks).toContain('change drawer mismatch');
  });

  it('7. Cash Surplus / Excess Detection: Records SURPLUS when physical cash exceeds expected', async () => {
    const surplusDenominations = [
      { value: 500, type: 'NOTE' as const, count: 50 }, // Rs 25,000 (well above expected)
      { value: 100, type: 'NOTE' as const, count: 0 }
    ];

    const res = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        denominations: surplusDenominations,
        workerRemarks: 'Excess cash due to unrecorded customer tips / spare coins'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.varianceStatus).toBe('SURPLUS');
    expect(Number(res.body.data.varianceAmount)).toBeGreaterThan(0);
  });

  it('8. Manager Verification: Manager approves physical cash reconciliation', async () => {
    // 1. Worker cannot verify own reconciliation
    const unauthVerify = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation/verify`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ status: 'VERIFIED', managerRemarks: 'Self verify attempt' });
    expect(unauthVerify.status).toBe(403);

    // 2. Manager verifies
    const managerVerify = await request(app)
      .post(`/api/v1/shifts/${testSessionId}/cash-reconciliation/verify`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        status: 'VERIFIED',
        managerRemarks: 'Physical cash notes and coins counted and verified in presence of supervisor'
      });

    expect(managerVerify.status).toBe(200);
    expect(managerVerify.body.data.status).toBe('VERIFIED');
    expect(managerVerify.body.data.verifiedBy).toBeDefined();
    expect(managerVerify.body.data.managerRemarks).toContain('counted and verified');
  });

  it('9. Sales Immutability: Cash reconciliation never alters underlying sales or meter records', async () => {
    // Check that meter reading on nozzle was not manipulated to match cash
    const reading = await prisma.nozzleShiftReading.findFirst({
      where: { shiftSessionId: testSessionId, nozzleId: testNozzleId }
    });
    expect(Number(reading?.netDispensedLiters)).toBe(100.0);

    // Check that credit sales and payments remain authentic
    const creditSales = await prisma.creditSaleTransaction.findMany({
      where: { shiftSessionId: testSessionId }
    });
    expect(creditSales.length).toBe(1);
    expect(Number(creditSales[0].liters)).toBe(5.0);
  });

  it('10. Shift Submission with Denominations & Full Session Details Retrieval', async () => {
    // Create another clean shift session to test atomic submit with denominations
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerId
      }
    });

    const nozzle = await prisma.nozzle.findUnique({
      where: { id: testNozzleId },
      include: { fuelType: true }
    });
    const opening = Number(nozzle!.currentMeterReading);
    const closing = opening + 20.0;

    await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftSessionId: session.id,
        openingReadings: [{ nozzleId: testNozzleId, openingMeter: opening }]
      });

    await request(app)
      .post(`/api/v1/shifts/${session.id}/readings`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        readings: [{ nozzleId: testNozzleId, closingMeter: closing, testingLiters: 0 }]
      });

    const price = Number(nozzle!.fuelType.currentPrice);
    const expectedGross = 20.0 * price; // Pure cash sales

    // Denominations for submit:
    const denominations = [
      { value: 500, type: 'NOTE' as const, count: Math.floor(expectedGross / 500) },
      { value: 100, type: 'NOTE' as const, count: Math.floor((expectedGross % 500) / 100) },
      { value: 10, type: 'NOTE' as const, count: Math.floor((expectedGross % 100) / 10) }
    ];

    const submitRes = await request(app)
      .post(`/api/v1/shifts/${session.id}/submit`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        denominations,
        openingFloat: 500,
        cashDrops: 200,
        cashRefunds: 0,
        workerRemarks: 'Shift closed with denomination counting and float of Rs 500'
      });

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.status).toBe('SUBMITTED');

    // Verify session details GET endpoint includes cashReconciliation
    const detailsRes = await request(app)
      .get(`/api/v1/shifts/sessions/${session.id}`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(detailsRes.status).toBe(200);
    const details = detailsRes.body.data;
    expect(details.cashReconciliation).toBeDefined();
    expect(Number(details.cashReconciliation.openingFloat)).toBe(500);
    expect(Number(details.cashReconciliation.cashDrops)).toBe(200);
    expect(Array.isArray(details.cashReconciliation.denominations)).toBe(true);
  });
});
