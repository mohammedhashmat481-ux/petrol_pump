import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';

let adminToken: string;
let workerToken: string;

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
});

describe('PHASE 4 - REPORTS, BUSINESS ANALYTICS & AUDIT HISTORY', () => {
  it('1. Daily Sales Report: should return forecourt sales breakdown with accurate volume and amount totals', async () => {
    const res = await request(app)
      .get('/api/v1/reports/daily-sales?period=daily')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.dateRange).toBeDefined();
    expect(data.summary).toBeDefined();
    expect(data.summary.totalRecords).toBeGreaterThanOrEqual(0);
    expect(typeof data.summary.totalNetLitresSold).toBe('number');
    expect(typeof data.summary.totalSalesAmount).toBe('number');
    expect(Array.isArray(data.records)).toBe(true);
  });

  it('2. Financial Report: should compute petrol vs diesel revenue, payment modes, expenses and cashflow', async () => {
    const res = await request(app)
      .get('/api/v1/reports/financial?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.revenueByFuel).toBeDefined();
    expect(typeof data.revenueByFuel.petrolRevenue).toBe('number');
    expect(typeof data.revenueByFuel.dieselRevenue).toBe('number');
    expect(typeof data.revenueByFuel.totalFuelRevenue).toBe('number');

    expect(data.paymentCollections).toBeDefined();
    expect(typeof data.paymentCollections.cash).toBe('number');
    expect(typeof data.paymentCollections.upi).toBe('number');

    expect(data.cashFlowAndPnL).toBeDefined();
    expect(typeof data.cashFlowAndPnL.totalExpenses).toBe('number');
    expect(typeof data.cashFlowAndPnL.totalPurchaseCost).toBe('number');
  });

  it('3. Employee Performance Report: should aggregate shifts, working hours, sales volume and collections', async () => {
    const res = await request(app)
      .get('/api/v1/reports/employees?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.employees)).toBe(true);
    expect(data.employees.length).toBeGreaterThanOrEqual(1);

    const firstEmp = data.employees[0];
    expect(firstEmp.fullName).toBeDefined();
    expect(typeof firstEmp.numberOfShifts).toBe('number');
    expect(typeof firstEmp.workingHours).toBe('number');
    expect(typeof firstEmp.totalLitres).toBe('number');
    expect(typeof firstEmp.totalSales).toBe('number');
  });

  it('4. Stock Reconciliation Report: should display opening, purchases, sales, testing and variances', async () => {
    const res = await request(app)
      .get('/api/v1/reports/stock?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.tanks)).toBe(true);
    expect(data.tanks.length).toBeGreaterThanOrEqual(2);

    const petrolTank = data.tanks.find((t: any) => t.fuelCode === 'MS');
    expect(petrolTank).toBeDefined();
    expect(typeof petrolTank.openingStock).toBe('number');
    expect(typeof petrolTank.purchases).toBe('number');
    expect(typeof petrolTank.sales).toBe('number');
    expect(typeof petrolTank.expectedClosing).toBe('number');
    expect(typeof petrolTank.physicalStock).toBe('number');
    expect(typeof petrolTank.difference).toBe('number');
  });

  it('5. Machine-wise Report: should summarize volume and revenue per dispenser unit', async () => {
    const res = await request(app)
      .get('/api/v1/reports/machines?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.machines)).toBe(true);
    expect(data.machines.length).toBeGreaterThanOrEqual(2);
    expect(data.machines[0].machineNumber).toBeDefined();
  });

  it('6. Nozzle-wise Efficiency Report: should compute volume, testing and revenue per nozzle', async () => {
    const res = await request(app)
      .get('/api/v1/reports/nozzles?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.nozzles)).toBe(true);
    expect(data.nozzles.length).toBeGreaterThanOrEqual(4);
    expect(data.nozzles[0].nozzleNumber).toBeDefined();
  });

  it('7. Supplier Purchase Report: should summarize fuel billed, received and transit shortages', async () => {
    const res = await request(app)
      .get('/api/v1/reports/suppliers?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.suppliers)).toBe(true);
    expect(data.suppliers.length).toBeGreaterThanOrEqual(2);
  });

  it('8. Customer Credit Ledger Report: should show credit limits, period sales and current balances', async () => {
    const res = await request(app)
      .get('/api/v1/reports/customer-credit?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.customers)).toBe(true);
    expect(data.customers.length).toBeGreaterThanOrEqual(1);
    expect(data.customers[0].companyName).toBeDefined();
    expect(typeof data.customers[0].currentBalance).toBe('number');
  });

  it('9. Searchable Audit History: should retrieve action audit trail with actor and timestamp', async () => {
    const res = await request(app)
      .get('/api/v1/reports/history?limit=10')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(Array.isArray(data.logs)).toBe(true);
    expect(data.pagination).toBeDefined();
    expect(data.pagination.total).toBeGreaterThanOrEqual(1);

    const log = data.logs[0];
    expect(log.entityName).toBeDefined();
    expect(log.action).toBeDefined();
    expect(log.user).toBeDefined();
    expect(log.createdAt).toBeDefined();
  });

  it('10. CSV Export: should generate downloadable CSV data stream with headers and valid formatting', async () => {
    const res = await request(app)
      .get('/api/v1/reports/export?type=daily-sales&period=monthly')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('daily-sales-report');
    expect(res.text).toContain('Opening Meter');
    expect(res.text).toContain('Closing Meter');
    expect(res.text).toContain('Net Litres Sold');
  });
});
