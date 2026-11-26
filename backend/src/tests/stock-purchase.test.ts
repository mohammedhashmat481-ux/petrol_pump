import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let workerToken: string;
let petrolTankId: string;
let dieselTankId: string;
let petrolFuelId: string;
let dieselFuelId: string;
let testSupplierId: string;
let createdPurchaseId: string;
let createdDipReadingId: string;
let createdAdjustmentId: string;

beforeAll(async () => {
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

  // 3. Fetch seeded tanks and fuels (prefer T-01 with calibration chart)
  const tanks = await prisma.tank.findMany({ include: { fuelType: true } });
  const pTank = tanks.find((t) => t.identifier === 'T-01') || tanks.find((t) => t.fuelType.code === 'MS');
  const dTank = tanks.find((t) => t.identifier === 'T-02') || tanks.find((t) => t.fuelType.code === 'HSD');

  if (pTank && dTank) {
    petrolTankId = pTank.id;
    dieselTankId = dTank.id;
    petrolFuelId = pTank.fuelTypeId;
    dieselFuelId = dTank.fuelTypeId;
  }
});

describe('PHASE 3 - STOCK & PURCHASE MANAGEMENT INTEGRATION TESTS', () => {
  it('1. Suppliers: should list seeded suppliers and create a new supplier', async () => {
    // List suppliers
    const listRes = await request(app)
      .get('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(2);

    // Create a new supplier
    const createRes = await request(app)
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Hindustan Petroleum Corporation Ltd (HPCL)',
        supplierCode: `SUP-HPCL-${Date.now().toString().slice(-4)}`,
        contactPerson: 'Karan Mehra',
        phone: '+919830055667',
        email: 'sales@hpcl.in',
        gstin: '19AAACH2801F1Z2',
        address: 'HPCL Terminal, Rajbandh, Durgapur, WB'
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.id).toBeDefined();
    testSupplierId = createRes.body.data.id;
  });

  it('2. Multi-Product Purchase Entry: should record decantation with invoice vs received shortage and chamber details', async () => {
    const res = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplierId: testSupplierId,
        purchaseDate: '2026-11-25',
        indentNumber: `IND-2026-${Date.now().toString().slice(-4)}`,
        invoiceNumber: `INV-OMC-${Date.now().toString().slice(-5)}`,
        tankerNumber: 'WB-19-JK-4455',
        driverName: 'Sardar Balwinder Singh',
        driverPhone: '+919876543210',
        deliveryTime: '2026-11-25T10:30:00Z',
        remarks: 'OMC Morning tanker delivery',
        status: 'SUBMITTED',
        items: [
          {
            fuelTypeId: petrolFuelId,
            tankId: petrolTankId,
            invoiceQuantity: 5000.0,
            actualReceivedQuantity: 4985.0, // 15L transit shortage
            purchaseRate: 98.5,
            densityObserved: 742.5,
            temperatureObserved: 28.5,
            chamberNumber: 'Chamber 1 (Petrol)',
            tankDipBeforeMm: 1200,
            tankDipAfterMm: 1550,
            remarks: 'Decanted to T-01'
          },
          {
            fuelTypeId: dieselFuelId,
            tankId: dieselTankId,
            invoiceQuantity: 6000.0,
            actualReceivedQuantity: 5990.0, // 10L transit shortage
            purchaseRate: 86.2,
            densityObserved: 835.0,
            temperatureObserved: 28.0,
            chamberNumber: 'Chamber 2 (Diesel)',
            tankDipBeforeMm: 1100,
            tankDipAfterMm: 1500,
            remarks: 'Decanted to T-02'
          }
        ]
      });

    expect(res.status).toBe(201);
    const purchase = res.body.data;
    expect(purchase.id).toBeDefined();
    createdPurchaseId = purchase.id;
    expect(purchase.status).toBe('SUBMITTED');
    expect(purchase.isStockUpdated).toBe(false);

    // Total calculations verification
    expect(Number(purchase.totalInvoiceQuantity)).toBe(11000);
    expect(Number(purchase.totalReceivedQuantity)).toBe(10975);
    expect(Number(purchase.totalShortageQuantity)).toBe(25);
    expect(Number(purchase.totalInvoiceAmount)).toBe(5000 * 98.5 + 6000 * 86.2);
  });

  it('3. Purchase Workflow: Manager should verify the decantation', async () => {
    const res = await request(app)
      .post(`/api/v1/purchases/${createdPurchaseId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('VERIFIED');
    expect(res.body.data.verifiedById).toBeDefined();
  });

  it('4. Purchase Approval & Stock Update: should approve purchase, increment tank stock, and record in StockLedger', async () => {
    // Record current stock before approval
    const tankBefore = await prisma.tank.findUnique({ where: { id: petrolTankId } });
    const initialPetrolStock = Number(tankBefore?.currentStockLiters || 0);

    const res = await request(app)
      .post(`/api/v1/purchases/${createdPurchaseId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.isStockUpdated).toBe(true);

    // Verify target tank stock incremented by exactly 4985 L
    const tankAfter = await prisma.tank.findUnique({ where: { id: petrolTankId } });
    const finalPetrolStock = Number(tankAfter?.currentStockLiters || 0);
    expect(finalPetrolStock).toBe(initialPetrolStock + 4985);

    // Verify StockLedger contains PURCHASE_RECEIPT
    const ledgerEntry = await prisma.stockLedger.findFirst({
      where: {
        referenceId: createdPurchaseId,
        tankId: petrolTankId,
        transactionType: 'PURCHASE_RECEIPT'
      }
    });

    expect(ledgerEntry).toBeDefined();
    expect(Number(ledgerEntry?.quantityIn)).toBe(4985);
    expect(Number(ledgerEntry?.balanceAfter)).toBe(finalPetrolStock);
  });

  it('5. Idempotency Guard: should prevent duplicate purchase stock updates', async () => {
    const res = await request(app)
      .post(`/api/v1/purchases/${createdPurchaseId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(409);
    expect(res.body.error?.message || res.body.message).toContain('already been approved');
  });

  it('6. Piecewise Linear DIP Calibration: should calculate exact interpolated volume for non-linear tanks', async () => {
    // T-01 calibration chart in seed:
    // { dipMm: 500, volumeLiters: 4800 }
    // { dipMm: 1000, volumeLiters: 10200 }
    // At dipMm = 750 (midpoint):
    // fraction = (750 - 500) / (1000 - 500) = 0.5
    // expected volume = 4800 + 0.5 * (10200 - 4800) = 4800 + 2700 = 7500 Litres

    const res = await request(app)
      .post(`/api/v1/stock/tanks/${petrolTankId}/calibrate-dip`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dipMm: 750 });

    expect(res.status).toBe(200);
    expect(res.body.data.convertedVolumeLiters).toBe(7500);
    expect(res.body.data.hasCalibrationChart).toBe(true);
  });

  it('7. Manual DIP Measurement: should record DIP and calculate physical variance against stock ledger', async () => {
    const res = await request(app)
      .post('/api/v1/stock/dip-readings')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        tankId: petrolTankId,
        readingDate: '2026-11-25',
        dipMm: 1500, // Chart: 15600 L
        waterDipMm: 0,
        readingSource: 'MANUAL_DIP',
        remarks: 'Daily morning dip audit'
      });

    expect(res.status).toBe(201);
    const reading = res.body.data;
    expect(reading.id).toBeDefined();
    createdDipReadingId = reading.id;
    expect(Number(reading.actualPhysicalStock)).toBe(15600);
    expect(reading.expectedClosingStock).toBeDefined();
    expect(reading.varianceLiters).toBeDefined();
    expect(reading.isAdjustmentApplied).toBe(false);
  });

  it('8. Physical Stock Reconciliation: should apply DIP variance and record in StockLedger', async () => {
    const res = await request(app)
      .post(`/api/v1/stock/dip-readings/${createdDipReadingId}/reconcile`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.updatedReading.isAdjustmentApplied).toBe(true);

    // Verify tank currentStock matches the physical DIP volume
    const tank = await prisma.tank.findUnique({ where: { id: petrolTankId } });
    expect(Number(tank?.currentStockLiters)).toBe(15600);

    // Verify StockLedger contains DIP_RECONCILIATION entry
    const ledger = await prisma.stockLedger.findFirst({
      where: {
        referenceId: createdDipReadingId,
        transactionType: 'DIP_RECONCILIATION'
      }
    });

    expect(ledger).toBeDefined();
    expect(Number(ledger?.balanceAfter)).toBe(15600);
  });

  it('9. Authorized Stock Adjustments: should request and approve calibration/evaporation adjustment', async () => {
    // Request adjustment
    const reqRes = await request(app)
      .post('/api/v1/stock/adjustments')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        tankId: petrolTankId,
        adjustmentType: 'LOSS',
        volumeLiters: 15.0,
        reason: 'Evaporation loss and weekly density temperature compensation'
      });

    expect(reqRes.status).toBe(201);
    expect(reqRes.body.data.status).toBe('PENDING_APPROVAL');
    createdAdjustmentId = reqRes.body.data.id;

    // Approve adjustment
    const approveRes = await request(app)
      .post(`/api/v1/stock/adjustments/${createdAdjustmentId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.approvedAdj.status).toBe('APPROVED');

    // Tank stock should decrease from 15600 by 15 => 15585
    const tank = await prisma.tank.findUnique({ where: { id: petrolTankId } });
    expect(Number(tank?.currentStockLiters)).toBe(15585);

    // Stock ledger should log ADJUSTMENT_LOSS
    const ledger = await prisma.stockLedger.findFirst({
      where: {
        referenceId: createdAdjustmentId,
        transactionType: 'ADJUSTMENT_LOSS'
      }
    });

    expect(ledger).toBeDefined();
    expect(Number(ledger?.quantityOut)).toBe(15);
    expect(Number(ledger?.balanceAfter)).toBe(15585);
  });

  it('10. Stock Summary & Alert Reporting: should reflect real-time tank volumes, ledger movements and alerts', async () => {
    const res = await request(app)
      .get('/api/v1/stock/summary')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const summaries = res.body.data;
    expect(summaries.length).toBeGreaterThanOrEqual(2);

    const petrolSummary = summaries.find((s: any) => s.tankId === petrolTankId);
    expect(petrolSummary).toBeDefined();
    expect(petrolSummary.capacityLiters).toBe(20000);
    expect(petrolSummary.currentStockLiters).toBe(15585);
    expect(petrolSummary.fillPercentage).toBeGreaterThan(0);
    expect(petrolSummary.isLowStock).toBe(false); // 15585 > 1500 minimum
    expect(petrolSummary.latestDipReading).toBeDefined();

    // Verify Stock Ledger pagination endpoint
    const ledgerRes = await request(app)
      .get(`/api/v1/stock/ledger?tankId=${petrolTankId}&limit=10`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.data.entries.length).toBeGreaterThan(0);
    expect(ledgerRes.body.data.pagination.total).toBeGreaterThan(0);
  });
});
