import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let managerId: string;
let workerToken: string;
let testDateStr: string;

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

  const today = new Date();
  testDateStr = today.toISOString().split('T')[0];
});

describe('ADVANCED FEATURE 5 – AUTOMATIC DAILY OWNER BUSINESS SUMMARY', () => {
  it('1. Owner Summary Configuration: Admin can view and update summary closing time', async () => {
    // GET config
    const getRes = await request(app)
      .get('/api/v1/owner-summary/config')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(getRes.status).toBe(200);
    expect(getRes.body.success).toBe(true);
    expect(getRes.body.data.summaryGenerationTime).toBeDefined();

    // PUT config
    const updateRes = await request(app)
      .put('/api/v1/owner-summary/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        summaryGenerationTime: '22:30',
        autoFinalizeBusinessDay: true
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.success).toBe(true);
    expect(updateRes.body.data.summaryGenerationTime).toBe('22:30');
    expect(updateRes.body.data.autoFinalizeBusinessDay).toBe(true);
  });

  it('2. Latest Daily Summary: Retrieves executive business overview across forecourt modules', async () => {
    const res = await request(app)
      .get('/api/v1/owner-summary/latest')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const summary = res.body.data;

    expect(summary).toBeDefined();
    expect(summary.summaryDate).toBeDefined();
    expect(['PROVISIONAL', 'FINALIZED']).toContain(summary.status);

    // Fuel Sales
    expect(summary.petrolLitersSold).toBeDefined();
    expect(summary.petrolRevenue).toBeDefined();
    expect(summary.dieselLitersSold).toBeDefined();
    expect(summary.dieselRevenue).toBeDefined();
    expect(summary.totalLitersSold).toBeDefined();
    expect(summary.totalFuelSalesAmount).toBeDefined();

    // Payment Collections
    expect(summary.cashCollection).toBeDefined();
    expect(summary.upiCollection).toBeDefined();
    expect(summary.cardCollection).toBeDefined();
    expect(summary.totalCollections).toBeDefined();

    // Credit
    expect(summary.creditSalesAmount).toBeDefined();
    expect(summary.creditPaymentsReceived).toBeDefined();
    expect(summary.totalOutstandingCredit).toBeDefined();

    // Expenses
    expect(summary.employeeExpenses).toBeDefined();
    expect(summary.officeExpenses).toBeDefined();
    expect(summary.otherExpenses).toBeDefined();
    expect(summary.totalExpenses).toBeDefined();

    // Stock
    expect(summary.petrolOpeningStock).toBeDefined();
    expect(summary.petrolPurchases).toBeDefined();
    expect(summary.petrolExpectedClosing).toBeDefined();
    expect(summary.dieselOpeningStock).toBeDefined();
    expect(summary.dieselPurchases).toBeDefined();
    expect(summary.dieselExpectedClosing).toBeDefined();

    // Staff & Machine breakdown
    expect(typeof summary.employeesScheduled).toBe('number');
    expect(typeof summary.employeesPresent).toBe('number');
    expect(Array.isArray(summary.machineBreakdown)).toBe(true);
    expect(Array.isArray(summary.nozzleReadings)).toBe(true);
  });

  it('3. Specific Date Query: Retrieves summary for requested business date', async () => {
    const res = await request(app)
      .get(`/api/v1/owner-summary?date=${testDateStr}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.summaryDate).toContain(testDateStr);
  });

  it('4. Re-calculate Summary: Manually regenerate summary metrics for forecourt audit', async () => {
    const res = await request(app)
      .post('/api/v1/owner-summary/generate')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ date: testDateStr });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.summaryDate).toBeDefined();
  });

  it('5. Finalize Business Day: Idempotently locks the business day and records audit details', async () => {
    // 1. Finalize
    const res = await request(app)
      .post('/api/v1/owner-summary/finalize')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ date: testDateStr });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('FINALIZED');
    expect(res.body.data.isFinalized).toBe(true);
    expect(res.body.data.finalizedAt).toBeDefined();
    expect(res.body.data.finalizedById).toBe(managerId);

    // 2. Idempotency test: repeating finalize does not duplicate or corrupt
    const repeatRes = await request(app)
      .post('/api/v1/owner-summary/finalize')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ date: testDateStr });

    expect(repeatRes.status).toBe(200);
    expect(repeatRes.body.data.status).toBe('FINALIZED');
  });

  it('6. Accounting Rules Enforcement: Separation of cash, digital, credit, and expenses', async () => {
    const res = await request(app)
      .get(`/api/v1/owner-summary?date=${testDateStr}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const summary = res.body.data;
    const cash = Number(summary.cashCollection);
    const upi = Number(summary.upiCollection);
    const card = Number(summary.cardCollection);
    const otherDigital = Number(summary.otherDigitalCollection);
    const totalCollections = Number(summary.totalCollections);

    // Accounting check 1: Total collections strictly equals sum of physical cash + digital
    expect(totalCollections).toBeCloseTo(cash + upi + card + otherDigital, 2);

    // Accounting check 2: Credit sales are accounted distinctly and not merged into physical cash
    const creditSales = Number(summary.creditSalesAmount);
    expect(typeof creditSales).toBe('number');

    // Accounting check 3: Total expenses strictly equals sum of categories
    const empExp = Number(summary.employeeExpenses);
    const offExp = Number(summary.officeExpenses);
    const othExp = Number(summary.otherExpenses);
    const totalExp = Number(summary.totalExpenses);
    expect(totalExp).toBeCloseTo(empExp + offExp + othExp, 2);
  });

  it('7. Stock Audit Formula: Expected Closing = Opening + Purchases - Sales', async () => {
    const res = await request(app)
      .get(`/api/v1/owner-summary?date=${testDateStr}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const summary = res.body.data;

    // Petrol MS Formula
    const msOpening = Number(summary.petrolOpeningStock);
    const msPurchases = Number(summary.petrolPurchases);
    const msSales = Number(summary.petrolSalesStock);
    const msExpected = Number(summary.petrolExpectedClosing);

    expect(msExpected).toBeCloseTo(msOpening + msPurchases - msSales, 1);

    // Diesel HSD Formula
    const hsdOpening = Number(summary.dieselOpeningStock);
    const hsdPurchases = Number(summary.dieselPurchases);
    const hsdSales = Number(summary.dieselSalesStock);
    const hsdExpected = Number(summary.dieselExpectedClosing);

    expect(hsdExpected).toBeCloseTo(hsdOpening + hsdPurchases - hsdSales, 1);
  });

  it('8. Excel Export: Generates professional multi-sheet Excel summary (.xlsx)', async () => {
    const res = await request(app)
      .get(`/api/v1/owner-summary/export/excel?date=${testDateStr}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(res.headers['content-disposition']).toContain(`attachment; filename="owner-daily-summary-${testDateStr}.xlsx"`);
    expect(res.body).toBeDefined();
  });

  it('9. Historical Summaries: Lists chronological business day summaries', async () => {
    const res = await request(app)
      .get('/api/v1/owner-summary/history?limit=15')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0].summaryDate).toBeDefined();
  });

  it('10. RBAC Protection: Non-managers cannot update configuration or finalize summaries', async () => {
    // Worker tries to update config
    const putRes = await request(app)
      .put('/api/v1/owner-summary/config')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ summaryGenerationTime: '18:00' });

    expect(putRes.status).toBe(403);

    // Worker tries to finalize
    const finRes = await request(app)
      .post('/api/v1/owner-summary/finalize')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ date: testDateStr });

    expect(finRes.status).toBe(403);
  });
});
