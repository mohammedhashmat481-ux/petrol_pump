import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../server.js';
import { prisma } from '../core/prisma.js';

let adminToken: string;
let managerToken: string;
let managerId: string;
let workerToken: string;
let workerId: string;
let shiftMasterId: string;
let testShiftSessionId: string;
let testAttendanceId: string;
let testScheduleId: string;
let testLeaveRequestId: string;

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

  // 2. Fetch or create a test shift master
  let shift = await prisma.shiftMaster.findFirst({ where: { status: 'ACTIVE' } });
  if (!shift) {
    shift = await prisma.shiftMaster.create({
      data: {
        name: 'Morning Test Shift',
        startTime: '06:00',
        endTime: '14:00',
        gracePeriodMinutes: 15,
        breakDurationMinutes: 30,
        status: 'ACTIVE'
      }
    });
  }
  shiftMasterId = shift.id;

  // 3. Clean up any existing attendance records for worker today to start fresh
  const today = new Date();
  const normalizedToday = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));

  await prisma.attendanceCorrectionLog.deleteMany({
    where: { attendance: { employeeId: workerId } }
  });

  await prisma.employeeAttendance.deleteMany({
    where: {
      employeeId: workerId,
      attendanceDate: normalizedToday
    }
  });

  // Create an active test shift session for financial separation testing
  let session = await prisma.shiftSession.findFirst({
    where: { status: { in: ['SCHEDULED', 'STARTED'] } }
  });
  if (!session) {
    session = await prisma.shiftSession.create({
      data: {
        shiftMasterId,
        shiftDate: normalizedToday,
        status: 'STARTED',
        openedById: workerId,
        openedAt: new Date()
      }
    });
  }
  testShiftSessionId = session.id;
});

describe('ADVANCED FEATURE 4 – EMPLOYEE ATTENDANCE AND SHIFT TRACKING', () => {
  it('1. Worker Clock In: records check-in time, identifies scheduled shift, and calculates status', async () => {
    const res = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftMasterId,
        remarks: 'Started morning duty on forecourt'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.employeeId).toBe(workerId);
    expect(res.body.data.checkInTime).toBeDefined();
    expect(['PRESENT', 'LATE']).toContain(res.body.data.status);
    expect(res.body.data.shiftMasterId).toBe(shiftMasterId);

    testAttendanceId = res.body.data.id;
  });

  it('2. Prevent Duplicate Attendance: Repeated clock-in returns existing active record', async () => {
    const res = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftMasterId,
        remarks: 'Duplicate attempt'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // Must return the exact same attendance id
    expect(res.body.data.id).toBe(testAttendanceId);
  });

  it('3. Connect Attendance with Financial Shift Session', async () => {
    // When worker connects operational work, link shiftSessionId
    const res = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftMasterId,
        shiftSessionId: testShiftSessionId
      });

    expect(res.status).toBe(200);
    expect(res.body.data.shiftSessionId).toBe(testShiftSessionId);

    // Verify in database
    const dbRecord = await prisma.employeeAttendance.findUnique({
      where: { id: testAttendanceId }
    });
    expect(dbRecord?.shiftSessionId).toBe(testShiftSessionId);
  });

  it('4. Worker Clock Out: records logout time, calculates duration & DOES NOT close financial shift', async () => {
    const res = await request(app)
      .post('/api/v1/attendance/check-out')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        remarks: 'Shift completed, handing over cash drawer'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.checkOutTime).toBeDefined();
    expect(typeof res.body.data.workingDurationMinutes).toBe('number');

    // CRUCIAL CONSTRAINT CHECK:
    // Financial shift session must NOT be closed automatically!
    const financialSession = await prisma.shiftSession.findUnique({
      where: { id: testShiftSessionId }
    });
    expect(financialSession).toBeDefined();
    expect(financialSession?.status).not.toBe('CLOSED');
  });

  it('5. Manager Correction with Mandatory Reason: creates immutable audit trail in AttendanceCorrectionLog', async () => {
    const previousRecord = await prisma.employeeAttendance.findUnique({
      where: { id: testAttendanceId }
    });

    const res = await request(app)
      .post(`/api/v1/attendance/${testAttendanceId}/correct`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        status: 'PRESENT',
        overtimeMinutes: 45,
        reason: 'Authorized forecourt overtime for fuel tanker decantation assistance'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('PRESENT');
    expect(res.body.data.overtimeMinutes).toBe(45);

    // Verify correction log audit entry
    const correctionLog = await prisma.attendanceCorrectionLog.findFirst({
      where: { attendanceId: testAttendanceId },
      include: { correctedBy: true }
    });

    expect(correctionLog).toBeDefined();
    expect(correctionLog?.correctedById).toBe(managerId);
    expect(correctionLog?.newStatus).toBe('PRESENT');
    expect(correctionLog?.newOvertimeMinutes).toBe(45);
    expect(correctionLog?.reason).toContain('decantation assistance');
  });

  it('6. Overtime Approval: Manager approves overtime hours', async () => {
    const res = await request(app)
      .post(`/api/v1/attendance/${testAttendanceId}/approve-overtime`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        approvedMinutes: 45,
        remarks: 'Approved by Shift Supervisor'
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.approvedOvertimeMinutes).toBe(45);
    expect(res.body.data.overtimeApprovedBy).toBeDefined();
  });

  it('7. Rotational Schedules: Admin can configure schedules and view active rosters', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    const createRes = await request(app)
      .post('/api/v1/attendance/schedules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeId: workerId,
        shiftMasterId,
        effectiveDate: tomorrowStr,
        isRotational: true,
        rotationFrequency: 'WEEKLY'
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    expect(createRes.body.data.isRotational).toBe(true);
    expect(createRes.body.data.rotationFrequency).toBe('WEEKLY');

    testScheduleId = createRes.body.data.id;

    // List schedules
    const listRes = await request(app)
      .get(`/api/v1/attendance/schedules?employeeId=${workerId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data.some((s: any) => s.id === testScheduleId)).toBe(true);

    // Deactivate schedule
    const delRes = await request(app)
      .delete(`/api/v1/attendance/schedules/${testScheduleId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(200);
    expect(delRes.body.data.status).toBe('INACTIVE');
  });

  it('8. Leave Management: Worker applies for leave, Manager approves, and attendance marked LEAVE', async () => {
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const nextWeekEnd = new Date(nextWeek);
    nextWeekEnd.setDate(nextWeekEnd.getDate() + 1);

    const startStr = nextWeek.toISOString().split('T')[0];
    const endStr = nextWeekEnd.toISOString().split('T')[0];

    // Worker applies
    const applyRes = await request(app)
      .post('/api/v1/attendance/leave/apply')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        leaveType: 'CASUAL',
        startDate: startStr,
        endDate: endStr,
        reason: 'Family function in hometown'
      });

    expect(applyRes.status).toBe(201);
    expect(applyRes.body.data.status).toBe('PENDING');
    expect(applyRes.body.data.totalDays).toBe(2);

    testLeaveRequestId = applyRes.body.data.id;

    // Manager approves
    const processRes = await request(app)
      .post(`/api/v1/attendance/leave/${testLeaveRequestId}/process`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        status: 'APPROVED'
      });

    expect(processRes.status).toBe(200);
    expect(processRes.body.data.status).toBe('APPROVED');

    // Verify attendance records were automatically created with status LEAVE
    const leaveAttendance = await prisma.employeeAttendance.findFirst({
      where: {
        employeeId: workerId,
        status: 'LEAVE'
      }
    });

    expect(leaveAttendance).toBeDefined();
    expect(leaveAttendance?.status).toBe('LEAVE');
    expect(leaveAttendance?.remarks).toContain('Approved Leave (CASUAL)');
  });

  it('9. Daily Attendance & Monthly Matrix Reports', async () => {
    // 1. Daily Attendance Listing
    const todayStr = new Date().toISOString().split('T')[0];
    const dailyRes = await request(app)
      .get(`/api/v1/attendance?date=${todayStr}`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(dailyRes.status).toBe(200);
    expect(dailyRes.body.data.records).toBeDefined();
    expect(dailyRes.body.data.stats).toBeDefined();
    expect(dailyRes.body.data.stats.totalRecords).toBeGreaterThan(0);

    // 2. Monthly Matrix
    const month = new Date().getMonth() + 1;
    const year = new Date().getFullYear();
    const monthlyRes = await request(app)
      .get(`/api/v1/attendance/monthly?month=${month}&year=${year}&employeeId=${workerId}`)
      .set('Authorization', `Bearer ${managerToken}`);

    expect(monthlyRes.status).toBe(200);
    expect(monthlyRes.body.data.employees).toBeDefined();
    expect(monthlyRes.body.data.employees.length).toBeGreaterThan(0);
    const workerSummary = monthlyRes.body.data.employees[0];
    expect(workerSummary.metrics).toBeDefined();
    expect(typeof workerSummary.metrics.attendancePercentage).toBe('number');
  });

  it('10. Specialized Attendance Reports: Late arrivals, absences, and overtime', async () => {
    // Late arrivals report
    const lateRes = await request(app)
      .get('/api/v1/attendance/reports?type=LATE')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(lateRes.status).toBe(200);
    expect(lateRes.body.data.type).toBe('LATE');
    expect(Array.isArray(lateRes.body.data.records)).toBe(true);

    // Overtime report
    const otRes = await request(app)
      .get('/api/v1/attendance/reports?type=OVERTIME')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(otRes.status).toBe(200);
    expect(otRes.body.data.type).toBe('OVERTIME');
    expect(Array.isArray(otRes.body.data.records)).toBe(true);

    // Employee full history
    const historyRes = await request(app)
      .get(`/api/v1/attendance/employee/${workerId}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.records).toBeDefined();
    expect(historyRes.body.data.leaveRequests).toBeDefined();
  });
});
