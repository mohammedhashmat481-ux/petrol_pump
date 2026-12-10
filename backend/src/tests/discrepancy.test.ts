import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let managerId: string;
let workerToken: string;
let workerId: string;

let testNozzleId: string;
let testTankId: string;
let testSupplierId: string;
let createdDiscrepancyId: string;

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

  // 2. Clear any pending submitted shifts to ensure clean isolation
  await prisma.shiftSession.updateMany({
    where: { status: { in: ['SUBMITTED', 'UNDER_VERIFICATION'] } },
    data: { status: 'APPROVED', approvedAt: new Date() }
  });
  await prisma.creditSaleTransaction.deleteMany({
    where: { billNumber: 'DUPLICATE-BILL-TEST-888' }
  });

  // 3. Fetch test nozzle, tank, supplier
  const nozzle = await prisma.nozzle.findFirst({
    where: { status: 'ACTIVE' },
    include: { fuelType: true, tank: true }
  });
  testNozzleId = nozzle!.id;
  testTankId = nozzle!.tankId;

  const supplier = await prisma.supplier.findFirst();
  testSupplierId = supplier!.id;
});

describe('ADVANCED FEATURE 3 – AUTOMATIC DISCREPANCY DETECTION AND ALERT SYSTEM', () => {
  it('1. Configurable Thresholds: Admin can view and customize discrepancy thresholds', async () => {
    // GET thresholds
    const getRes = await request(app)
      .get('/api/v1/discrepancies/thresholds')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.maxTestingLitersPerShift).toBeDefined();
    expect(getRes.body.data.cashVarianceCriticalThreshold).toBeDefined();

    // PUT thresholds
    const putRes = await request(app)
      .put('/api/v1/discrepancies/thresholds')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        maxTestingLitersPerShift: 20.0,
        unusuallyHighSalesLiters: 4000.0,
        unusuallyLowSalesLiters: 10.0,
        cashVarianceWarningThreshold: 100.0,
        cashVarianceCriticalThreshold: 600.0,
        stockDipToleranceLiters: 75.0,
        purchaseQuantityToleranceLiters: 15.0,
        shiftClosingGraceHours: 3.0,
        priceCalculationTolerance: 2.0
      });

    expect(putRes.status).toBe(200);
    expect(Number(putRes.body.data.maxTestingLitersPerShift)).toBe(20.0);
    expect(Number(putRes.body.data.cashVarianceCriticalThreshold)).toBe(600.0);
  });

  it('2. Meter Discrepancy Detection: Flags excessive testing liters (> 20 L)', async () => {
    // Create test session with excessive testing
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'STARTED',
        openedById: workerId
      }
    });

    const nozzle = await prisma.nozzle.findUnique({
      where: { id: testNozzleId },
      include: { fuelType: true }
    });
    const opening = Number(nozzle!.currentMeterReading);
    const closing = opening + 100.0;
    const testingLiters = 25.0; // Exceeds threshold of 20.0 L

    await prisma.nozzleShiftReading.create({
      data: {
        shiftSession: { connect: { id: session.id } },
        nozzle: { connect: { id: testNozzleId } },
        attendant: { connect: { id: workerId } },
        confirmedBy: { connect: { id: workerId } },
        openingMeter: opening,
        openingConfirmed: true,
        closingMeter: closing,
        testingLiters,
        meterDifference: 100.0,
        netDispensedLiters: 75.0,
        pricePerLiter: nozzle!.fuelType.currentPrice,
        grossAmount: 75.0 * Number(nozzle!.fuelType.currentPrice)
      }
    });

    // Run discrepancy scan
    const scanRes = await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ shiftSessionId: session.id });

    expect(scanRes.status).toBe(200);

    // Verify discrepancy record was generated
    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        shiftSessionId: session.id,
        type: 'EXCESSIVE_TESTING'
      }
    });

    expect(disc).toBeDefined();
    expect(disc?.category).toBe('METER_READING');
    expect(disc?.severity).toBe('WARNING');
    expect(disc?.actualValue).toContain('25');
  });

  it('3. Meter Counter Anomaly: Flags closing reading lower than opening (CLOSING_LOWER_THAN_OPENING)', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'STARTED',
        openedById: workerId
      }
    });

    const nozzle = await prisma.nozzle.findUnique({
      where: { id: testNozzleId },
      include: { fuelType: true }
    });
    const opening = Number(nozzle!.currentMeterReading);
    const invalidClosing = opening - 50.0; // Counter dropped without rollover

    await prisma.nozzleShiftReading.create({
      data: {
        shiftSession: { connect: { id: session.id } },
        nozzle: { connect: { id: testNozzleId } },
        attendant: { connect: { id: workerId } },
        confirmedBy: { connect: { id: workerId } },
        openingMeter: opening,
        openingConfirmed: true,
        closingMeter: invalidClosing,
        testingLiters: 0,
        meterDifference: -50.0,
        netDispensedLiters: -50.0,
        pricePerLiter: nozzle!.fuelType.currentPrice,
        grossAmount: 0,
        isRolloverApproved: false
      }
    });

    // Run scan
    await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ shiftSessionId: session.id });

    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        shiftSessionId: session.id,
        type: 'CLOSING_LOWER_THAN_OPENING'
      }
    });

    expect(disc).toBeDefined();
    expect(disc?.severity).toBe('CRITICAL');
  });

  it('4. Financial Discrepancy Detection: Flags Critical Cash Shortage (CASH_VARIANCE)', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SUBMITTED',
        openedById: workerId
      }
    });

    // Create settlement with severe cash shortage (Expected ₹10,000, Actual ₹5,000 -> Diff -₹5,000 > Critical ₹600)
    await prisma.shiftSettlement.create({
      data: {
        shiftSessionId: session.id,
        totalFuelSalesAmount: 10000.0,
        grossRevenue: 10000.0,
        cashCollected: 5000.0,
        upiCollected: 0.0,
        debitCardCollected: 0.0,
        creditCardCollected: 0.0,
        fleetCardCollected: 0.0,
        creditSalesAmount: 0.0,
        expensesDeducted: 0.0,
        totalAccounted: 5000.0,
        cashExpected: 10000.0,
        varianceAmount: -5000.0,
        varianceStatus: 'SHORTAGE',
        remarks: 'Cash drawer deficit'
      }
    });

    await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ shiftSessionId: session.id });

    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        shiftSessionId: session.id,
        type: 'CASH_VARIANCE'
      }
    });

    expect(disc).toBeDefined();
    expect(disc?.category).toBe('FINANCIAL');
    expect(disc?.severity).toBe('CRITICAL');
    expect(disc?.difference).toContain('-5000');
  });

  it('5. Stock Discrepancy Detection: Flags Underground Tank DIP Variance exceeding tolerance', async () => {
    // Create Tank DIP record with high variance (Expected 15,000 L, Actual 14,700 L -> Diff -300 L > 75 L)
    const dip = await prisma.tankDipReading.create({
      data: {
        tankId: testTankId,
        readingDate: new Date(),
        dipMm: 1250.0,
        convertedVolumeLiters: 14700.0,
        bookOpeningStock: 15000.0,
        expectedClosingStock: 15000.0,
        actualPhysicalStock: 14700.0,
        varianceLiters: -300.0,
        enteredById: workerId
      }
    });

    await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ tankId: testTankId });

    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        tankId: testTankId,
        type: 'STOCK_VARIANCE'
      },
      orderBy: { detectedAt: 'desc' }
    });

    expect(disc).toBeDefined();
    expect(disc?.category).toBe('STOCK');
    expect(disc?.difference).toBeDefined();
  });

  it('6. Purchase Decantation Shortage: Flags OMC Supplier shortage (> 15 L)', async () => {
    // Create Purchase with shortage (Invoice 20,000 L, Received 19,850 L -> Shortage 150 L)
    const po = await prisma.purchaseOrder.create({
      data: {
        supplierId: testSupplierId,
        purchaseDate: new Date(),
        indentNumber: 'IND-TEST-001',
        invoiceNumber: 'INV-TEST-IOCL-999',
        tankerNumber: 'WB-01-XX-9999',
        status: 'VERIFIED',
        totalInvoiceAmount: 1800000.0,
        totalInvoiceQuantity: 20000.0,
        totalReceivedQuantity: 19850.0,
        totalShortageQuantity: 150.0,
        createdById: workerId
      }
    });

    await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ purchaseOrderId: po.id });

    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        purchaseOrderId: po.id,
        type: 'PURCHASE_QUANTITY_MISMATCH'
      }
    });

    expect(disc).toBeDefined();
    expect(disc?.category).toBe('PURCHASE');
    expect(disc?.severity).toBe('CRITICAL');
  });

  it('7. Duplicate Transaction Detection: Flags duplicate credit bill numbers (DUPLICATE_TRANSACTION)', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const session = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'STARTED',
        openedById: workerId
      }
    });

    const customer = await prisma.creditCustomer.findFirst();
    const fuelType = await prisma.fuelType.findFirst();
    const duplicateBillNumber = 'DUPLICATE-BILL-TEST-888';

    // Insert two credit transactions with the identical bill number
    await prisma.creditSaleTransaction.create({
      data: {
        shiftSessionId: session.id,
        customerId: customer!.id,
        nozzleId: testNozzleId,
        fuelTypeId: fuelType!.id,
        liters: 20,
        ratePerLiter: fuelType!.currentPrice,
        totalAmount: 2000,
        billNumber: duplicateBillNumber,
        workerId
      }
    });

    await prisma.creditSaleTransaction.create({
      data: {
        shiftSessionId: session.id,
        customerId: customer!.id,
        nozzleId: testNozzleId,
        fuelTypeId: fuelType!.id,
        liters: 20,
        ratePerLiter: fuelType!.currentPrice,
        totalAmount: 2000,
        billNumber: duplicateBillNumber,
        workerId
      }
    });

    await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({});

    const disc = await prisma.discrepancyRecord.findFirst({
      where: {
        type: 'DUPLICATE_TRANSACTION',
        title: { contains: duplicateBillNumber }
      }
    });

    expect(disc).toBeDefined();
    expect(disc?.severity).toBe('CRITICAL');
    expect(disc?.actualValue).toContain('2 duplicate entries');
    createdDiscrepancyId = disc!.id;
  });

  it('8. Discrepancy Dashboard & Notification: GET /stats and /notifications return summary metrics and in-app alerts', async () => {
    // 1. Stats endpoint
    const statsRes = await request(app)
      .get('/api/v1/discrepancies/stats')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(statsRes.status).toBe(200);
    const stats = statsRes.body.data;
    expect(stats.totalOpen).toBeGreaterThan(0);
    expect(stats.criticalAlerts).toBeGreaterThan(0);
    expect(stats.categoryBreakdown).toBeDefined();

    // 2. Notifications endpoint
    const notifRes = await request(app)
      .get('/api/v1/discrepancies/notifications/me')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(notifRes.status).toBe(200);
    expect(Array.isArray(notifRes.body.data.notifications)).toBe(true);
    expect(notifRes.body.data.notifications.length).toBeGreaterThan(0);

    // 3. Mark notification as read
    const firstNotif = notifRes.body.data.notifications[0];
    const readRes = await request(app)
      .patch(`/api/v1/discrepancies/notifications/${firstNotif.id}/read`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(readRes.status).toBe(200);
    expect(readRes.body.data.isRead).toBe(true);
  });

  it('9. Discrepancy Workflow: Manager Assignment & Status Transition with Resolution History', async () => {
    // Ensure clean initial state for workflow
    await prisma.discrepancyRecord.update({
      where: { id: createdDiscrepancyId },
      data: { status: 'DETECTED', assignedManagerId: null, resolvedAt: null, resolvedById: null }
    });

    // 1. Assign discrepancy to Manager
    const assignRes = await request(app)
      .post(`/api/v1/discrepancies/${createdDiscrepancyId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        assignedManagerId: managerId,
        remarks: 'Assigned to Manager Vikram Singh for physical verification of duplicate bill slip'
      });

    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe('ASSIGNED');
    expect(assignRes.body.data.assignedManagerId).toBe(managerId);

    // 2. Move to UNDER_REVIEW
    const reviewRes = await request(app)
      .post(`/api/v1/discrepancies/${createdDiscrepancyId}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        status: 'UNDER_REVIEW',
        resolutionRemarks: 'Reviewing physical invoice carbon copy books with attendant.'
      });

    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('UNDER_REVIEW');

    // 3. Resolve Discrepancy
    const resolveRes = await request(app)
      .post(`/api/v1/discrepancies/${createdDiscrepancyId}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        status: 'RESOLVED',
        resolutionRemarks: 'Verified bill slip: Second entry was entered with typo in invoice number, corrected on physical register.',
        resolutionAction: 'AUTHORIZED_RESOLUTION'
      });

    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.status).toBe('RESOLVED');
    expect(resolveRes.body.data.resolvedAt).toBeDefined();

    // 4. Verify complete audit trail history in GET /:id
    const detailRes = await request(app)
      .get(`/api/v1/discrepancies/${createdDiscrepancyId}`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(detailRes.status).toBe(200);
    const disc = detailRes.body.data;
    expect(disc.history.length).toBeGreaterThanOrEqual(3);
    const actions = disc.history.map((h: any) => h.action);
    expect(actions).toContain('SYSTEM_DETECTED');
    expect(actions).toContain('ASSIGNMENT');
    expect(actions).toContain('RESOLVE');
  });

  it('10. Immutability & Human Authorization: Resolution does NOT alter underlying sales records', async () => {
    // Check that credit transactions with duplicate bill still exist authentically without forced automatic deletion
    const duplicateCount = await prisma.creditSaleTransaction.count({
      where: { billNumber: 'DUPLICATE-BILL-TEST-888' }
    });
    expect(duplicateCount).toBeGreaterThanOrEqual(2);

    // Unprivileged worker cannot resolve discrepancies
    const unauthRes = await request(app)
      .post(`/api/v1/discrepancies/${createdDiscrepancyId}/status`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        status: 'REJECTED',
        resolutionRemarks: 'Worker attempting unauthorized resolution'
      });

    expect(unauthRes.status).toBe(403);
  });
});
