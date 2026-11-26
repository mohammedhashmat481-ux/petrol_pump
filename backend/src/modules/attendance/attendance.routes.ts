import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { attendanceService } from './attendance.service.js';
import { sendSuccess } from '../../core/response.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { AttendanceStatus, LeaveType, LeaveStatus } from '@prisma/client';

const router = Router();
router.use(authMiddleware);

// Validation Schemas
const clockInSchema = z.object({
  body: z.object({
    employeeId: z.string().min(1).optional(),
    shiftMasterId: z.string().min(1).optional(),
    shiftSessionId: z.string().min(1).optional(),
    remarks: z.string().optional()
  })
});

const clockOutSchema = z.object({
  body: z.object({
    employeeId: z.string().min(1).optional(),
    attendanceId: z.string().min(1).optional(),
    remarks: z.string().optional()
  })
});

const correctAttendanceSchema = z.object({
  body: z.object({
    status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'HALF_DAY', 'LEAVE', 'WEEKLY_OFF'] as [string, ...string[]]).optional(),
    checkInTime: z.string().optional(),
    checkOutTime: z.string().optional().nullable(),
    overtimeMinutes: z.number().int().min(0).optional(),
    approvedOvertimeMinutes: z.number().int().min(0).optional(),
    reason: z.string().min(3, 'Correction reason must be at least 3 characters')
  })
});

const approveOvertimeSchema = z.object({
  body: z.object({
    approvedMinutes: z.number().int().min(0),
    remarks: z.string().optional()
  })
});

const createScheduleSchema = z.object({
  body: z.object({
    employeeId: z.string().min(1),
    shiftMasterId: z.string().min(1),
    effectiveDate: z.string().min(1),
    endDate: z.string().optional(),
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    isRotational: z.boolean().optional(),
    rotationFrequency: z.string().optional()
  })
});

const applyLeaveSchema = z.object({
  body: z.object({
    employeeId: z.string().min(1).optional(),
    leaveType: z.enum(['CASUAL', 'SICK', 'EARNED', 'UNPAID', 'OTHER'] as [string, ...string[]]),
    startDate: z.string().min(1),
    endDate: z.string().min(1),
    reason: z.string().min(3)
  })
});

const processLeaveSchema = z.object({
  body: z.object({
    status: z.enum(['APPROVED', 'REJECTED']),
    rejectionReason: z.string().optional()
  })
});

// ==========================================
// 1. DAILY ATTENDANCE & CHECK-IN / CHECK-OUT
// ==========================================

// GET /api/v1/attendance - Daily attendance with filters & live summary stats
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { date, employeeId, shiftMasterId, status, search } = req.query;

    const data = await attendanceService.getDailyAttendance({
      date: date ? String(date) : undefined,
      employeeId: employeeId ? String(employeeId) : undefined,
      shiftMasterId: shiftMasterId ? String(shiftMasterId) : undefined,
      status: status ? (String(status) as AttendanceStatus) : undefined,
      search: search ? String(search) : undefined
    });

    return sendSuccess(res, data, 'Daily attendance retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/attendance/check-in - Employee clock in
router.post(
  '/check-in',
  validate(clockInSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetEmpId = req.body.employeeId || req.user!.id;
      const record = await attendanceService.clockIn({
        employeeId: targetEmpId,
        shiftMasterId: req.body.shiftMasterId,
        shiftSessionId: req.body.shiftSessionId,
        remarks: req.body.remarks
      });

      return sendSuccess(res, record, 'Employee clock-in recorded');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/attendance/check-out - Employee clock out (does not close financial shift)
router.post(
  '/check-out',
  validate(clockOutSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetEmpId = req.body.employeeId || req.user!.id;
      const record = await attendanceService.clockOut({
        employeeId: targetEmpId,
        attendanceId: req.body.attendanceId,
        remarks: req.body.remarks
      });

      return sendSuccess(res, record, 'Employee clock-out recorded');
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 2. MONTHLY MATRIX & REPORTS
// ==========================================

// GET /api/v1/attendance/monthly - Monthly matrix and employee attendance percentages
router.get('/monthly', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const now = new Date();
    const month = req.query.month ? Number(req.query.month) : now.getMonth() + 1;
    const year = req.query.year ? Number(req.query.year) : now.getFullYear();
    const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;

    const data = await attendanceService.getMonthlyAttendance(month, year, employeeId);
    return sendSuccess(res, data, 'Monthly attendance matrix retrieved');
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/attendance/reports - Late arrivals, Absences, Overtime, Summary
router.get('/reports', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const type = (req.query.type as 'LATE' | 'ABSENT' | 'OVERTIME' | 'SUMMARY') || 'SUMMARY';
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;

    const data = await attendanceService.getReports(type, startDate, endDate);
    return sendSuccess(res, data, `${type} report generated`);
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 3. AUDIT CORRECTION & OVERTIME APPROVAL
// ==========================================

// POST /api/v1/attendance/:id/correct - Manager authorization to correct attendance
router.post(
  '/:id/correct',
  requireRole('OWNER', 'MANAGER'),
  validate(correctAttendanceSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await attendanceService.correctAttendance({
        attendanceId: id,
        managerId: req.user!.id,
        status: req.body.status as AttendanceStatus | undefined,
        checkInTime: req.body.checkInTime ? new Date(req.body.checkInTime) : undefined,
        checkOutTime: req.body.checkOutTime !== undefined ? (req.body.checkOutTime ? new Date(req.body.checkOutTime) : null as any) : undefined,
        overtimeMinutes: req.body.overtimeMinutes,
        approvedOvertimeMinutes: req.body.approvedOvertimeMinutes,
        reason: req.body.reason
      });

      return sendSuccess(res, result, 'Attendance record corrected and audited');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/attendance/:id/approve-overtime - Overtime approval
router.post(
  '/:id/approve-overtime',
  requireRole('OWNER', 'MANAGER'),
  validate(approveOvertimeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const updated = await attendanceService.approveOvertime(
        id,
        req.user!.id,
        req.body.approvedMinutes,
        req.body.remarks
      );

      return sendSuccess(res, updated, 'Overtime approved successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 4. SCHEDULES & ROTATIONAL ROSTER
// ==========================================

// GET /api/v1/attendance/schedules - List employee schedules
router.get('/schedules', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;
    const data = await attendanceService.getSchedules(employeeId);
    return sendSuccess(res, data, 'Employee schedules retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/attendance/schedules - Configure schedule or assign rotational shift
router.post(
  '/schedules',
  requireRole('OWNER', 'MANAGER'),
  validate(createScheduleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schedule = await attendanceService.createSchedule({
        ...req.body,
        assignedById: req.user!.id
      });
      return sendSuccess(res, schedule, 'Employee schedule configured successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/attendance/schedules/:id - Deactivate schedule
router.delete(
  '/schedules/:id',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deactivated = await attendanceService.deactivateSchedule(req.params.id);
      return sendSuccess(res, deactivated, 'Schedule deactivated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 5. LEAVE MANAGEMENT
// ==========================================

// POST /api/v1/attendance/leave/apply - Apply for leave
router.post(
  '/leave/apply',
  validate(applyLeaveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employeeId = req.body.employeeId || req.user!.id;
      const leave = await attendanceService.applyLeave({
        employeeId,
        leaveType: req.body.leaveType as LeaveType,
        startDate: req.body.startDate,
        endDate: req.body.endDate,
        reason: req.body.reason
      });
      return sendSuccess(res, leave, 'Leave request submitted successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/attendance/leave - View leave requests
router.get('/leave', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = req.query.status as LeaveStatus | undefined;
    const employeeId = req.query.employeeId ? String(req.query.employeeId) : undefined;
    const leaves = await attendanceService.getLeaveRequests(status, employeeId);
    return sendSuccess(res, leaves, 'Leave requests retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/attendance/leave/:id/process - Manager approve or reject leave
router.post(
  '/leave/:id/process',
  requireRole('OWNER', 'MANAGER'),
  validate(processLeaveSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const processed = await attendanceService.processLeaveRequest(
        id,
        req.user!.id,
        req.body.status,
        req.body.rejectionReason
      );
      return sendSuccess(res, processed, `Leave request ${req.body.status.toLowerCase()} successfully`);
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 6. EMPLOYEE ATTENDANCE HISTORY
// ==========================================

// GET /api/v1/attendance/employee/:employeeId - Full history for an employee
router.get('/employee/:employeeId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { employeeId } = req.params;
    const limit = req.query.limit ? Number(req.query.limit) : 60;
    const history = await attendanceService.getEmployeeAttendanceHistory(employeeId, limit);
    return sendSuccess(res, history, 'Employee attendance history retrieved');
  } catch (error) {
    next(error);
  }
});

export const attendanceRouter = router;
