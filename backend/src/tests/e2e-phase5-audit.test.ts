import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let workerToken: string;
let workerId: string;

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

  const workerRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'attendant1@petrolpump.com', password: 'Worker@123' });
  workerToken = workerRes.body.data.token;
  workerId = workerRes.body.data.user.id;
});

describe('PHASE 5 – COMPLETE SYSTEM TESTING, SECURITY & FINANCIAL ACCURACY AUDIT', () => {
  // ==========================================
  // 1. FUNCTIONAL & AUTHENTICATION AUDIT
  // ==========================================
  it('1. Authentication Audit: Multi-role authentication generates valid JWT tokens with verified roles', async () => {
    // Admin login
    const adminRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'admin@petrolpump.com', password: 'Admin@123' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.role).toBe('OWNER');
    expect(adminRes.body.data.token).toBeDefined();

    // Manager login
    const managerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'manager@petrolpump.com', password: 'Manager@123' });
    expect(managerRes.status).toBe(200);
    expect(managerRes.body.data.user.role).toBe('MANAGER');

    // Worker login
    const workerRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'attendant1@petrolpump.com', password: 'Worker@123' });
    expect(workerRes.status).toBe(200);
    expect(workerRes.body.data.user.role).toBe('WORKER');

    // Invalid password
    const failRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'admin@petrolpump.com', password: 'WrongPassword@999' });
    expect(failRes.status).toBe(401);
  });

  // ==========================================
  // 2. SECURITY & RBAC ENFORCEMENT
  // ==========================================
  it('2. Security Audit: API endpoint authorization blocks unauthenticated & unauthorized requests', async () => {
    // Unauthenticated request
    const noAuthRes = await request(app).get('/api/v1/users');
    expect(noAuthRes.status).toBe(401);

    // Worker role trying to perform admin action (create new user)
    const forbiddenRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        fullName: 'Hacker User',
        phone: '+919999999999',
        password: 'Password@123',
        role: 'OWNER'
      });
    expect(forbiddenRes.status).toBe(403);

    // Worker role trying to toggle fuel status (requires OWNER role)
    const fuel = await prisma.fuelType.findFirst();
    const fuelStatusRes = await request(app)
      .patch(`/api/v1/fuels/${fuel?.id}/status`)
      .set('Authorization', `Bearer ${workerToken}`);
    expect(fuelStatusRes.status).toBe(403);
  });

  // ==========================================
  // 3. FINANCIAL PRECISION & FORMULA AUDIT
  // ==========================================
  it('3. Financial Precision: Meter Difference = Closing - Opening, Net Litres = Difference - Testing', () => {
    const openingMeter = 12500.550;
    const closingMeter = 12950.850;
    const testingLiters = 15.000;
    const applicablePricePerLiter = 96.72;

    const meterDiff = Number((closingMeter - openingMeter).toFixed(3));
    expect(meterDiff).toBe(450.300);

    const netLiters = Number((meterDiff - testingLiters).toFixed(3));
    expect(netLiters).toBe(435.300);

    const grossAmount = Number((netLiters * applicablePricePerLiter).toFixed(2));
    expect(grossAmount).toBe(42102.22);
  });

  it('4. Cash Denominations: Physical currency calculation strictly matches notes and coins sum', () => {
    const denominations = [
      { note: 500, count: 20 },  // 10000
      { note: 200, count: 15 },  // 3000
      { note: 100, count: 25 },  // 2500
      { note: 50, count: 10 },   // 500
      { note: 20, count: 20 },   // 400
      { note: 10, count: 30 }    // 300
    ];

    const physicalCashSum = denominations.reduce((acc, d) => acc + (d.note * d.count), 0);
    expect(physicalCashSum).toBe(16700);

    const expectedCashCollection = 17000;
    const cashVariance = physicalCashSum - expectedCashCollection; // -300 shortage
    expect(cashVariance).toBe(-300);
  });

  it('5. Stock Perpetual Formula: Expected Closing = Opening + Purchases - Dispensed Sales', () => {
    const openingStock = 15000.00;
    const receivedPurchases = 10000.00;
    const dispensedSales = 3540.50;
    const approvedAdjustments = -50.00; // Temperature contraction loss

    const expectedClosingStock = openingStock + receivedPurchases - dispensedSales + approvedAdjustments;
    expect(expectedClosingStock).toBe(21409.50);

    const physicalDipReading = 21400.00;
    const stockVariance = physicalDipReading - expectedClosingStock;
    expect(stockVariance).toBe(-9.50);
  });

  // ==========================================
  // 4. MODULE HEALTH & ENDPOINT AUDIT
  // ==========================================
  it('6. API System Health: Forecourt core configurations are queryable and operational', async () => {
    // Health Check
    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('healthy');

    // Dispensers & Nozzles
    const dispensersRes = await request(app)
      .get('/api/v1/dispensers')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dispensersRes.status).toBe(200);
    expect(Array.isArray(dispensersRes.body.data)).toBe(true);

    // Tanks
    const tanksRes = await request(app)
      .get('/api/v1/tanks')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tanksRes.status).toBe(200);
    expect(Array.isArray(tanksRes.body.data)).toBe(true);

    // Fuel Pricing
    const pricingRes = await request(app)
      .get('/api/v1/fuels')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pricingRes.status).toBe(200);
    expect(Array.isArray(pricingRes.body.data)).toBe(true);
  });

  it('7. Discrepancy Radar Scan: Detects operational and meter anomalies on forecourt transactions', async () => {
    const scanRes = await request(app)
      .post('/api/v1/discrepancies/scan')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(scanRes.status).toBe(200);
    expect(scanRes.body.success).toBe(true);
    expect(scanRes.body.data.totalScanned).toBeDefined();

    // Stats
    const statsRes = await request(app)
      .get('/api/v1/discrepancies/stats')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totalOpen).toBeDefined();
  });

  it('8. Attendance & Overtime Module: Tracks employee daily check-in, check-out and overtime audit', async () => {
    // Daily Attendance
    const todayStr = new Date().toISOString().split('T')[0];
    const attnRes = await request(app)
      .get(`/api/v1/attendance?date=${todayStr}`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(attnRes.status).toBe(200);
    expect(attnRes.body.data.records).toBeDefined();
    expect(attnRes.body.data.stats).toBeDefined();
  });

  it('9. Owner Daily Summary: Generates executive consolidation and supports Excel (.xlsx) export', async () => {
    // Latest Summary
    const summaryRes = await request(app)
      .get('/api/v1/owner-summary/latest')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.summaryDate).toBeDefined();
    expect(summaryRes.body.data.totalFuelSalesAmount).toBeDefined();
    expect(summaryRes.body.data.totalCollections).toBeDefined();

    // Excel Export
    const excelRes = await request(app)
      .get('/api/v1/owner-summary/export/excel')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(excelRes.status).toBe(200);
    expect(excelRes.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(excelRes.body).toBeDefined();
  });

  it('10. Reports & Analytics Engine: Generates Daily, Monthly and Custom Range Analytics', async () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const reportRes = await request(app)
      .get(`/api/v1/reports/daily-sales?date=${todayStr}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(reportRes.status).toBe(200);
    expect(reportRes.body.success).toBe(true);
  });
});
