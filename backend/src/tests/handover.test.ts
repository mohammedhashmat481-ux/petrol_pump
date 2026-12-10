import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let workerAToken: string;
let workerBToken: string;

let workerAId: string;
let workerBId: string;
let managerId: string;

let shift1SessionId: string;
let shift2SessionId: string;
let testNozzle1Id: string;
let testNozzle2Id: string;

let initialOpeningNozzle1: number;
let initialOpeningNozzle2: number;
let shift1ClosingNozzle1: number;
let shift1ClosingNozzle2: number;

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

  const workerARes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'attendant1@petrolpump.com', password: 'Worker@123' });
  workerAToken = workerARes.body.data.token;
  workerAId = workerARes.body.data.user.id;

  const workerBRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: 'attendant2@petrolpump.com', password: 'Worker@123' });
  workerBToken = workerBRes.body.data.token;
  workerBId = workerBRes.body.data.user.id;

  // 2. Fetch active nozzles
  const nozzles = await prisma.nozzle.findMany({
    where: { status: 'ACTIVE' },
    orderBy: { nozzleNumber: 'asc' },
    take: 2
  });
  testNozzle1Id = nozzles[0].id;
  testNozzle2Id = nozzles[1].id;
});

describe('ADVANCED FEATURE 1 – AUTOMATIC EMPLOYEE SHIFT HANDOVER', () => {
  it('1. Worker A starts shift, enters readings, and submits shift', async () => {
    // Create dedicated clean scheduled session for Worker A
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift1 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerAId
      }
    });
    shift1SessionId = shift1.id;

    // Worker A checks context
    const ctxRes = await request(app)
      .get('/api/v1/shifts/worker-context')
      .set('Authorization', `Bearer ${workerAToken}`);
    expect(ctxRes.status).toBe(200);

    const n1 = ctxRes.body.data.assignedNozzles.find((n: any) => n.nozzleId === testNozzle1Id);
    const n2 = ctxRes.body.data.assignedNozzles.find((n: any) => n.nozzleId === testNozzle2Id);

    initialOpeningNozzle1 = n1.suggestedOpeningMeter;
    initialOpeningNozzle2 = n2.suggestedOpeningMeter;
    shift1ClosingNozzle1 = Math.round((initialOpeningNozzle1 + 500.500) * 1000) / 1000;
    shift1ClosingNozzle2 = Math.round((initialOpeningNozzle2 + 250.250) * 1000) / 1000;

    // Confirm initial opening reading for Nozzle 1 & 2
    const openRes = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerAToken}`)
      .send({
        shiftSessionId: shift1SessionId,
        openingReadings: [
          { nozzleId: testNozzle1Id, openingMeter: initialOpeningNozzle1 },
          { nozzleId: testNozzle2Id, openingMeter: initialOpeningNozzle2 }
        ]
      });
    expect(openRes.status).toBe(200);

    // Worker A enters closing readings
    const readingsRes = await request(app)
      .post(`/api/v1/shifts/${shift1SessionId}/readings`)
      .set('Authorization', `Bearer ${workerAToken}`)
      .send({
        readings: [
          { nozzleId: testNozzle1Id, closingMeter: shift1ClosingNozzle1, testingLiters: 5 },
          { nozzleId: testNozzle2Id, closingMeter: shift1ClosingNozzle2, testingLiters: 0 }
        ]
      });
    expect(readingsRes.status).toBe(200);

    // Worker A records cash and submits shift
    const submitRes = await request(app)
      .post(`/api/v1/shifts/${shift1SessionId}/submit`)
      .set('Authorization', `Bearer ${workerAToken}`)
      .send({
        cashInHand: 50000,
        workerRemarks: 'Worker A completed morning shift'
      });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.status).toBe('SUBMITTED');
  });

  it('2. Handover Block: Worker B is blocked from automatic handover while previous shift is pending manager approval', async () => {
    // Create new shift session for Worker B
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift2 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerBId
      }
    });
    shift2SessionId = shift2.id;

    // Worker B attempts to confirm opening reading without manager override while Shift 1 is SUBMITTED
    const blockRes = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerBToken}`)
      .send({
        shiftSessionId: shift2SessionId,
        openingReadings: [
          { nozzleId: testNozzle1Id, openingMeter: shift1ClosingNozzle1 }
        ]
      });

    expect(blockRes.status).toBe(422);
    const msg = blockRes.body.error?.message || blockRes.body.message;
    expect(msg).toMatch(/pending manager approval/i);
  });

  it('3. Manager Verification & Approval: Manager approves Worker A shift', async () => {
    // Manager approves Shift 1
    const approveRes = await request(app)
      .post(`/api/v1/shifts/${shift1SessionId}/approve`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');

    // Verify readings are marked verified and nozzle currentMeterReading is updated
    const nozzle1 = await prisma.nozzle.findUnique({ where: { id: testNozzle1Id } });
    expect(Number(nozzle1?.currentMeterReading)).toBe(shift1ClosingNozzle1);
  });

  it('4. Display Handover Details: Worker B context automatically retrieves Worker A closing readings as suggested opening', async () => {
    const ctxRes = await request(app)
      .get('/api/v1/shifts/worker-context')
      .set('Authorization', `Bearer ${workerBToken}`);

    expect(ctxRes.status).toBe(200);
    const data = ctxRes.body.data;

    // Verify Worker B identification
    expect(data.employee.id).toBe(workerBId);

    // Verify nozzle handover data for Nozzle 1
    const n1 = data.assignedNozzles.find((n: any) => n.nozzleId === testNozzle1Id);
    expect(n1).toBeDefined();
    expect(n1.handover).toBeDefined();

    // Check display rules: Previous Worker, Previous Shift, Previous Closing Reading, Current Worker, Current Shift, Suggested Opening
    expect(n1.handover.previousWorkerName).toMatch(/Rahul Verma/i);
    expect(n1.handover.previousClosingReading).toBe(shift1ClosingNozzle1);
    expect(n1.handover.suggestedOpeningReading).toBe(shift1ClosingNozzle1);
    expect(n1.suggestedOpeningMeter).toBe(shift1ClosingNozzle1);
    expect(n1.handover.currentWorkerName).toMatch(/Amit Kumar/i);
    expect(n1.handover.isPreviousShiftPendingApproval).toBe(false);

    // Verify Nozzle-Specific Isolation for Nozzle 2
    const n2 = data.assignedNozzles.find((n: any) => n.nozzleId === testNozzle2Id);
    expect(n2).toBeDefined();
    expect(n2.handover.previousClosingReading).toBe(shift1ClosingNozzle2);
    expect(n2.handover.suggestedOpeningReading).toBe(shift1ClosingNozzle2);
    expect(n2.suggestedOpeningMeter).toBe(shift1ClosingNozzle2);
    // Crucial check: Nozzle 2 reading must NOT equal Nozzle 1 reading
    expect(n2.suggestedOpeningMeter).not.toBe(n1.suggestedOpeningMeter);
  });

  it('5. Worker B confirms opening reading: creates ShiftHandoverLog with exact match', async () => {
    const confirmRes = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerBToken}`)
      .send({
        shiftSessionId: shift2SessionId,
        openingReadings: [
          { nozzleId: testNozzle1Id, openingMeter: shift1ClosingNozzle1 },
          { nozzleId: testNozzle2Id, openingMeter: shift1ClosingNozzle2 }
        ]
      });

    expect(confirmRes.status).toBe(200);

    // Verify ShiftHandoverLog in database
    const handoverLog = await prisma.shiftHandoverLog.findFirst({
      where: {
        toSessionId: shift2SessionId,
        nozzleId: testNozzle1Id
      }
    });

    expect(handoverLog).toBeDefined();
    expect(handoverLog?.outgoingWorkerId).toBe(workerAId);
    expect(handoverLog?.incomingWorkerId).toBe(workerBId);
    expect(Number(handoverLog?.previousClosingMeter)).toBe(shift1ClosingNozzle1);
    expect(Number(handoverLog?.suggestedOpeningMeter)).toBe(shift1ClosingNozzle1);
    expect(Number(handoverLog?.actualOpeningMeter)).toBe(shift1ClosingNozzle1);
    expect(handoverLog?.isMismatch).toBe(false);
    expect(handoverLog?.isMeterReset).toBe(false);
    expect(handoverLog?.handoverTimestamp).toBeDefined();
  });

  it('6. Mismatch Detection: Rejects reading mismatch without explanation reason', async () => {
    // Create new scheduled session for mismatch testing
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift3 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerBId
      }
    });

    const mismatchedMeter = shift1ClosingNozzle1 + 15.500; // Physical meter drifted/differed

    // Attempt confirm without mismatchReason
    const mismatchRes = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerBToken}`)
      .send({
        shiftSessionId: shift3.id,
        openingReadings: [
          {
            nozzleId: testNozzle1Id,
            openingMeter: mismatchedMeter
          }
        ]
      });

    expect(mismatchRes.status).toBe(422);
    const msg = mismatchRes.body.error?.message || mismatchRes.body.message;
    expect(msg).toMatch(/Reading mismatch/i);
    expect(msg).toMatch(/reason is required/i);
  });

  it('7. Mismatch Exception: Allows mismatch when reason is provided and records discrepancy in handover log', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift4 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerBId
      }
    });

    const mismatchedMeter = Math.round((shift1ClosingNozzle1 + 2.500) * 1000) / 1000;

    const res = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerBToken}`)
      .send({
        shiftSessionId: shift4.id,
        openingReadings: [
          {
            nozzleId: testNozzle1Id,
            openingMeter: mismatchedMeter,
            isMismatch: true,
            mismatchReason: 'Customer vehicle refueled between shift transition'
          }
        ]
      });

    expect(res.status).toBe(200);

    const log = await prisma.shiftHandoverLog.findFirst({
      where: {
        toSessionId: shift4.id,
        nozzleId: testNozzle1Id
      }
    });

    expect(log).toBeDefined();
    expect(log?.isMismatch).toBe(true);
    expect(Number(log?.mismatchDiff)).toBe(2.500);
    expect(log?.mismatchReason).toContain('Customer vehicle refueled');
  });

  it('8. Meter Reset: Supports authorized meter reset for dispenser replacement with manager authorization', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift5 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerBId
      }
    });

    // Unprivileged worker cannot reset meter without reason or authorization
    const unauthReset = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${workerBToken}`)
      .send({
        shiftSessionId: shift5.id,
        openingReadings: [
          {
            nozzleId: testNozzle1Id,
            openingMeter: 0.000,
            isMeterReset: true
          }
        ]
      });
    expect([400, 403, 422]).toContain(unauthReset.status);

    // Authorized reset with reason and manager token
    const authReset = await request(app)
      .post('/api/v1/shifts/open-confirm')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        shiftSessionId: shift5.id,
        managerOverride: true,
        managerOverrideReason: 'Dispenser totalizer replacement authorized by manager',
        openingReadings: [
          {
            nozzleId: testNozzle1Id,
            openingMeter: 0.000,
            isMeterReset: true,
            resetReason: 'Dispenser pulser unit replaced by OEM technician'
          }
        ]
      });

    expect(authReset.status).toBe(200);

    const resetLog = await prisma.shiftHandoverLog.findFirst({
      where: {
        toSessionId: shift5.id,
        nozzleId: testNozzle1Id
      }
    });

    expect(resetLog).toBeDefined();
    expect(resetLog?.isMeterReset).toBe(true);
    expect(Number(resetLog?.actualOpeningMeter)).toBe(0.000);
    expect(resetLog?.resetReason).toContain('Dispenser pulser unit replaced');
    expect(resetLog?.managerOverrideId).toBeDefined();
  });

  it('9. Manager Override Endpoint: Resolves handover exception via dedicated endpoint', async () => {
    const shiftMaster = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
    const shift6 = await prisma.shiftSession.create({
      data: {
        shiftMasterId: shiftMaster!.id,
        shiftDate: new Date(),
        status: 'SCHEDULED',
        openedById: workerBId
      }
    });

    const res = await request(app)
      .post('/api/v1/shifts/handover/manager-override')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        shiftSessionId: shift6.id,
        nozzleId: testNozzle2Id,
        approvedOpeningMeter: 8205.000,
        reason: 'Manager verified physical mechanical register reading',
        isMeterReset: false
      });

    expect(res.status).toBe(200);
    expect(res.body.data.success).toBe(true);

    const log = await prisma.shiftHandoverLog.findFirst({
      where: {
        toSessionId: shift6.id,
        nozzleId: testNozzle2Id
      }
    });
    expect(log).toBeDefined();
    expect(log?.managerOverrideId).toBe(managerId);
    expect(log?.overrideReason).toContain('Manager verified physical mechanical register');
  });

  it('10. Historical Handover Audit Trail: GET /api/v1/shifts/handover/logs returns complete audit records', async () => {
    const res = await request(app)
      .get('/api/v1/shifts/handover/logs')
      .set('Authorization', `Bearer ${managerToken}`)
      .query({ nozzleId: testNozzle1Id });

    expect(res.status).toBe(200);
    const logs = res.body.data;
    expect(Array.isArray(logs)).toBe(true);
    expect(logs.length).toBeGreaterThan(0);

    const firstLog = logs[0];
    expect(firstLog.nozzle).toBeDefined();
    expect(firstLog.nozzle.nozzleNumber).toBeDefined();
    expect(firstLog.previousClosingMeter).toBeDefined();
    expect(firstLog.actualOpeningMeter).toBeDefined();
    expect(firstLog.handoverTimestamp).toBeDefined();
    expect(firstLog.incomingWorker).toBeDefined();
  });
});
