import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let workerToken: string;
let petrolFuelId: string;
let machine1Id: string;
let tank1Id: string;
const testSuffix = Date.now().toString().slice(-5);

beforeAll(async () => {
  // Test login for Owner
  const adminRes = await request(app)
    .post('/api/v1/auth/login')
    .send({
      identifier: 'admin@petrolpump.com',
      password: 'Admin@123'
    });

  expect(adminRes.status).toBe(200);
  expect(adminRes.body.data.token).toBeDefined();
  adminToken = adminRes.body.data.token;

  // Test login for Worker
  const workerRes = await request(app)
    .post('/api/v1/auth/login')
    .send({
      identifier: 'attendant1@petrolpump.com',
      password: 'Worker@123'
    });

  expect(workerRes.status).toBe(200);
  expect(workerRes.body.data.token).toBeDefined();
  workerToken = workerRes.body.data.token;
});

afterAll(async () => {
  // Clean up any test-specific records
  await prisma.nozzle.deleteMany({
    where: { nozzleNumber: { contains: 'Test' } }
  }).catch(() => {});

  await prisma.tank.deleteMany({
    where: { identifier: { contains: 'T-TST' } }
  }).catch(() => {});

  await prisma.shiftMaster.deleteMany({
    where: { name: { contains: 'Test' } }
  }).catch(() => {});
});

describe('1. Authentication & RBAC', () => {
  it('should fetch authenticated profile for Owner', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('OWNER');
    expect(res.body.data.email).toBe('admin@petrolpump.com');
  });

  it('should prevent Worker from changing fuel prices (RBAC forbidden)', async () => {
    const fuelsRes = await request(app)
      .get('/api/v1/fuels')
      .set('Authorization', `Bearer ${workerToken}`);

    expect(fuelsRes.status).toBe(200);
    const fuel = fuelsRes.body.data[0];

    const forbiddenRes = await request(app)
      .post(`/api/v1/fuels/${fuel.id}/price`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        newPrice: 108.50,
        reason: 'Unauthorized attempt by worker'
      });

    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe('FORBIDDEN');
  });
});

describe('2. Fuel Pricing & Audit History', () => {
  it('should allow Owner to update fuel price and record historical audit log', async () => {
    const fuelsRes = await request(app)
      .get('/api/v1/fuels')
      .set('Authorization', `Bearer ${adminToken}`);

    const petrol = fuelsRes.body.data.find((f: any) => f.code === 'MS');
    expect(petrol).toBeDefined();
    petrolFuelId = petrol.id;

    const newRate = 106.75;
    const priceRes = await request(app)
      .post(`/api/v1/fuels/${petrol.id}/price`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newPrice: newRate,
        reason: 'Government excise duty hike'
      });

    expect(priceRes.status).toBe(200);
    expect(Number(priceRes.body.data.fuel.currentPrice)).toBe(newRate);

    // Verify history audit record
    const historyRes = await request(app)
      .get(`/api/v1/fuels/prices/history?fuelTypeId=${petrol.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.length).toBeGreaterThan(0);
    expect(Number(historyRes.body.data[0].newPrice)).toBe(newRate);
    expect(historyRes.body.data[0].reason).toContain('excise duty');
  });
});

describe('3. Dynamic Tank Management', () => {
  it('should list configured tanks with calibration charts', async () => {
    const res = await request(app)
      .get('/api/v1/tanks')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    tank1Id = res.body.data[0].id;
  });

  it('should dynamically create a new fuel tank', async () => {
    const testTankId = `T-TST-${testSuffix}`;
    const res = await request(app)
      .post('/api/v1/tanks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Reserve Diesel Tank ${testSuffix}`,
        identifier: testTankId,
        fuelTypeId: petrolFuelId,
        capacityLiters: 15000,
        minimumStockLiters: 1000,
        currentStockLiters: 12000,
        status: 'ACTIVE',
        dipCalibrationChart: [
          { dipMm: 100, volumeLiters: 600 },
          { dipMm: 1000, volumeLiters: 7500 }
        ]
      });

    expect(res.status).toBe(201);
    expect(res.body.data.identifier).toBe(testTankId);
    expect(Number(res.body.data.capacityLiters)).toBe(15000);
  });
});

describe('4. Machine & Nozzle Configuration', () => {
  it('should verify initial machines exist and are configurable', async () => {
    const res = await request(app)
      .get('/api/v1/dispensers')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);

    const m1 = res.body.data.find((m: any) => m.machineNumber === 'Machine 1');
    const m2 = res.body.data.find((m: any) => m.machineNumber === 'Machine 2');

    expect(m1).toBeDefined();
    expect(m2).toBeDefined();
    expect(m1.nozzles.length).toBeGreaterThanOrEqual(2);
    expect(m2.nozzles.length).toBeGreaterThanOrEqual(2);

    machine1Id = m1.id;
  });

  it('should dynamically add a new nozzle to a machine', async () => {
    const testNozzleName = `Test Power Nozzle ${testSuffix}`;
    const res = await request(app)
      .post('/api/v1/dispensers/nozzles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        dispenserId: machine1Id,
        nozzleNumber: testNozzleName,
        fuelTypeId: petrolFuelId,
        tankId: tank1Id,
        currentMeterReading: 500.000,
        status: 'ACTIVE'
      });

    expect(res.status).toBe(201);
    expect(res.body.data.nozzleNumber).toBe(testNozzleName);
  });
});

describe('5. Flexible Shift Configuration', () => {
  it('should list configured shifts including overnight shift', async () => {
    const res = await request(app)
      .get('/api/v1/shifts')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3);

    const nightShift = res.body.data.find((s: any) => s.isOvernight);
    expect(nightShift).toBeDefined();
    expect(nightShift.isOvernight).toBe(true);
  });

  it('should create an overnight flexible shift automatically deduced', async () => {
    const res = await request(app)
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Test Graveyard Shift ${testSuffix}`,
        startTime: '23:00',
        endTime: '07:00',
        gracePeriodMinutes: 15,
        breakDurationMinutes: 60,
        status: 'ACTIVE'
      });

    expect(res.status).toBe(201);
    expect(res.body.data.isOvernight).toBe(true);
  });
});

describe('6. Real Database Dashboard Stats', () => {
  it('should retrieve real live stats with accurate counts and calculations', async () => {
    const res = await request(app)
      .get('/api/v1/dashboard/stats')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.station.pumpName).toBeDefined();
    expect(data.machines.total).toBeGreaterThanOrEqual(2);
    expect(data.nozzles.total).toBeGreaterThanOrEqual(4);
    expect(data.tanks.total).toBeGreaterThanOrEqual(2);
    expect(data.tanks.totalCapacityLiters).toBeGreaterThan(0);
    expect(data.fuels.length).toBeGreaterThanOrEqual(2);
    expect(data.staff.total).toBeGreaterThanOrEqual(4);
    expect(data.shifts.total).toBeGreaterThanOrEqual(3);
  });
});
