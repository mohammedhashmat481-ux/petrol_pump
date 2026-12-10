import { prisma } from '../../core/prisma.js';
import { BadRequestError, NotFoundError, ForbiddenError } from '../../core/errors.js';
import { AttendanceStatus, LeaveStatus, LeaveType } from '@prisma/client';

export interface ClockInParams {
  employeeId: string;
  shiftMasterId?: string;
  shiftSessionId?: string;
  remarks?: string;
  customTime?: Date;
}

export interface ClockOutParams {
  employeeId: string;
  attendanceId?: string;
  remarks?: string;
  customTime?: Date;
}

export interface AttendanceCorrectionParams {
  attendanceId: string;
  managerId: string;
  status?: AttendanceStatus;
  checkInTime?: Date;
  checkOutTime?: Date;
  overtimeMinutes?: number;
  approvedOvertimeMinutes?: number;
  reason: string;
}

export interface AttendanceFilterParams {
  date?: string;
  startDate?: string;
  endDate?: string;
  employeeId?: string;
  shiftMasterId?: string;
  status?: AttendanceStatus | 'ALL';
  search?: string;
}

export interface ScheduleCreateParams {
  employeeId: string;
  shiftMasterId: string;
  effectiveDate: string;
  endDate?: string;
  dayOfWeek?: number;
  isRotational?: boolean;
  rotationFrequency?: string;
  assignedById: string;
}

export interface LeaveApplyParams {
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
}

export class AttendanceService {
  /**
   * Helper: Normalize a date to midnight UTC for @db.Date storage
   */
  public normalizeDate(d?: Date | string): Date {
    const date = d ? new Date(d) : new Date();
    return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  }

  /**
   * Check in / Clock in an employee
   */
  public async clockIn(params: ClockInParams) {
    const { employeeId, shiftSessionId, remarks, customTime } = params;
    const now = customTime || new Date();
    const today = this.normalizeDate(now);

    // 1 & 2. Verify employee and check existing attendance record concurrently
    const [employee, existing] = await Promise.all([
      prisma.user.findUnique({
        where: { id: employeeId },
        select: { id: true, status: true, fullName: true }
      }),
      prisma.employeeAttendance.findUnique({
        where: {
          employeeId_attendanceDate: {
            employeeId,
            attendanceDate: today
          }
        },
        include: {
          shiftMaster: true,
          corrections: true
        }
      })
    ]);
    if (!employee || employee.status !== 'ACTIVE') {
      throw new NotFoundError('Employee not found or inactive');
    }

    if (existing && existing.checkInTime) {
      // If already clocked in, return existing record to prevent duplicate entries
      // Update linked shiftSession if not linked yet
      if (shiftSessionId && !existing.shiftSessionId) {
        return await prisma.employeeAttendance.update({
          where: { id: existing.id },
          data: { shiftSessionId }
        });
      }
      return existing;
    }

    // 3. Resolve scheduled shift for today
    let shiftMasterId = params.shiftMasterId;
    let shift = null;

    if (shiftMasterId) {
      shift = await prisma.shiftMaster.findUnique({ where: { id: shiftMasterId } });
    }

    if (!shift) {
      // Check employee schedule roster for today
      const dayOfWeek = now.getDay();
      const schedule = await prisma.employeeSchedule.findFirst({
        where: {
          employeeId,
          status: 'ACTIVE',
          effectiveDate: { lte: today },
          OR: [
            { endDate: null },
            { endDate: { gte: today } }
          ],
          AND: [
            {
              OR: [
                { dayOfWeek: null },
                { dayOfWeek }
              ]
            }
          ]
        },
        include: { shiftMaster: true },
        orderBy: { createdAt: 'desc' }
      });

      if (schedule && schedule.shiftMaster) {
        shift = schedule.shiftMaster;
        shiftMasterId = shift.id;
      }
    }

    if (!shift) {
      // Fallback: check static shift assignments
      const assignment = await prisma.shiftAssignment.findFirst({
        where: { employeeId },
        include: { shift: true }
      });
      if (assignment) {
        shift = assignment.shift;
        shiftMasterId = shift.id;
      }
    }

    // Fallback default active shift if still none
    if (!shift) {
      shift = await prisma.shiftMaster.findFirst({
        where: { status: 'ACTIVE' }
      });
      if (shift) shiftMasterId = shift.id;
    }

    // 4. Calculate scheduled window and late arrival
    let scheduledStartTime: Date | null = null;
    let scheduledEndTime: Date | null = null;
    let isLate = false;
    let lateMinutes = 0;
    let status: AttendanceStatus = 'PRESENT';

    if (shift) {
      const [startH, startM] = shift.startTime.split(':').map(Number);
      scheduledStartTime = new Date(now);
      scheduledStartTime.setHours(startH, startM, 0, 0);

      const [endH, endM] = shift.endTime.split(':').map(Number);
      scheduledEndTime = new Date(now);
      scheduledEndTime.setHours(endH, endM, 0, 0);
      if (shift.isOvernight || scheduledEndTime <= scheduledStartTime) {
        scheduledEndTime.setDate(scheduledEndTime.getDate() + 1);
      }

      const graceMinutes = shift.gracePeriodMinutes ?? 15;
      const arrivalDiffMs = now.getTime() - scheduledStartTime.getTime();
      const arrivalDiffMins = Math.round(arrivalDiffMs / 60000);

      if (arrivalDiffMins > graceMinutes) {
        isLate = true;
        lateMinutes = arrivalDiffMins;
        status = 'LATE';
      }
    }

    // 5. Create or upsert attendance record
    const attendance = await prisma.employeeAttendance.upsert({
      where: {
        employeeId_attendanceDate: {
          employeeId,
          attendanceDate: today
        }
      },
      update: {
        shiftMasterId,
        shiftSessionId: shiftSessionId || undefined,
        scheduledStartTime,
        scheduledEndTime,
        checkInTime: now,
        isLate,
        lateMinutes,
        status,
        remarks: remarks || null
      },
      create: {
        employeeId,
        shiftMasterId,
        shiftSessionId: shiftSessionId || null,
        attendanceDate: today,
        scheduledStartTime,
        scheduledEndTime,
        checkInTime: now,
        isLate,
        lateMinutes,
        status,
        remarks: remarks || null
      },
      include: {
        employee: {
          select: { id: true, fullName: true, phone: true, role: true, designation: true }
        },
        shiftMaster: true
      }
    });

    return attendance;
  }

  /**
   * Clock out / Logout employee
   * Note: Does NOT automatically close any financial shift sessions!
   */
  public async clockOut(params: ClockOutParams) {
    const { employeeId, attendanceId, remarks, customTime } = params;
    const now = customTime || new Date();
    const today = this.normalizeDate(now);

    let record = null;
    if (attendanceId) {
      record = await prisma.employeeAttendance.findUnique({
        where: { id: attendanceId },
        include: { shiftMaster: true }
      });
    } else {
      record = await prisma.employeeAttendance.findUnique({
        where: {
          employeeId_attendanceDate: {
            employeeId,
            attendanceDate: today
          }
        },
        include: { shiftMaster: true }
      });
    }

    if (!record) {
      throw new NotFoundError('No active check-in attendance record found for today');
    }

    const checkIn = new Date(record.checkInTime);
    const durationMs = Math.max(0, now.getTime() - checkIn.getTime());
    const workingDurationMinutes = Math.round(durationMs / 60000);

    let isEarlyDeparture = false;
    let earlyDepartureMinutes = 0;
    let overtimeMinutes = 0;
    let newStatus = record.status;

    if (record.scheduledEndTime) {
      const scheduledEnd = new Date(record.scheduledEndTime);
      if (now.getTime() < scheduledEnd.getTime()) {
        const earlyDiffMins = Math.round((scheduledEnd.getTime() - now.getTime()) / 60000);
        if (earlyDiffMins > 15) {
          isEarlyDeparture = true;
          earlyDepartureMinutes = earlyDiffMins;
        }
      } else if (now.getTime() > scheduledEnd.getTime()) {
        overtimeMinutes = Math.round((now.getTime() - scheduledEnd.getTime()) / 60000);
      }
    }

    // Half day check: worked less than 4 hours (240 mins) on a scheduled shift
    if (workingDurationMinutes > 0 && workingDurationMinutes < 240 && newStatus !== 'LEAVE') {
      newStatus = 'HALF_DAY';
    }

    const updated = await prisma.employeeAttendance.update({
      where: { id: record.id },
      data: {
        checkOutTime: now,
        workingDurationMinutes,
        isEarlyDeparture,
        earlyDepartureMinutes,
        overtimeMinutes,
        status: newStatus,
        remarks: remarks ? `${record.remarks ? record.remarks + '; ' : ''}${remarks}` : record.remarks
      },
      include: {
        employee: {
          select: { id: true, fullName: true, phone: true, role: true, designation: true }
        },
        shiftMaster: true,
        shiftSession: {
          select: { id: true, status: true, shiftDate: true }
        }
      }
    });

    return updated;
  }

  /**
   * Link financial shift session to attendance
   */
  public async linkShiftSession(employeeId: string, shiftSessionId: string, date?: Date) {
    const targetDate = this.normalizeDate(date);
    const existing = await prisma.employeeAttendance.findUnique({
      where: {
        employeeId_attendanceDate: {
          employeeId,
          attendanceDate: targetDate
        }
      }
    });

    if (existing) {
      return await prisma.employeeAttendance.update({
        where: { id: existing.id },
        data: { shiftSessionId }
      });
    }

    // If attendance didn't exist, create it with PRESENT
    return await this.clockIn({
      employeeId,
      shiftSessionId
    });
  }

  /**
   * Daily Attendance listing with filters
   */
  public async getDailyAttendance(filters: AttendanceFilterParams) {
    const targetDate = filters.date ? this.normalizeDate(filters.date) : this.normalizeDate();

    const where: any = {
      attendanceDate: targetDate
    };

    if (filters.employeeId) {
      where.employeeId = filters.employeeId;
    }

    if (filters.shiftMasterId && filters.shiftMasterId !== 'ALL') {
      where.shiftMasterId = filters.shiftMasterId;
    }

    if (filters.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }

    if (filters.search) {
      where.employee = {
        OR: [
          { fullName: { contains: filters.search, mode: 'insensitive' } },
          { phone: { contains: filters.search } }
        ]
      };
    }

    const records = await prisma.employeeAttendance.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            role: true,
            designation: true
          }
        },
        shiftMaster: true,
        shiftSession: {
          select: { id: true, status: true, shiftDate: true }
        },
        verifiedBy: {
          select: { id: true, fullName: true }
        },
        overtimeApprovedBy: {
          select: { id: true, fullName: true }
        },
        corrections: {
          include: {
            correctedBy: { select: { fullName: true } }
          },
          orderBy: { createdAt: 'desc' }
        }
      },
      orderBy: { checkInTime: 'asc' }
    });

    // Also calculate daily statistics
    const stats = {
      totalRecords: records.length,
      present: records.filter((r) => r.status === 'PRESENT').length,
      late: records.filter((r) => r.status === 'LATE').length,
      absent: records.filter((r) => r.status === 'ABSENT').length,
      halfDay: records.filter((r) => r.status === 'HALF_DAY').length,
      leave: records.filter((r) => r.status === 'LEAVE' || r.status === 'ON_LEAVE').length,
      weeklyOff: records.filter((r) => r.status === 'WEEKLY_OFF').length,
      totalWorkingHours: +(
        records.reduce((acc, r) => acc + (r.workingDurationMinutes || 0), 0) / 60
      ).toFixed(2),
      totalOvertimeHours: +(
        records.reduce((acc, r) => acc + (r.overtimeMinutes || 0), 0) / 60
      ).toFixed(2)
    };

    return { records, stats, date: targetDate };
  }

  /**
   * Monthly Attendance Matrix & Employee Summaries
   */
  public async getMonthlyAttendance(month: number, year: number, employeeId?: string) {
    // month is 1-12
    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(year, month, 0).getDate();
    const endDate = new Date(Date.UTC(year, month - 1, daysInMonth));

    // Fetch active employees and attendance records concurrently
    const [employees, attendanceRecords] = await Promise.all([
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          ...(employeeId ? { id: employeeId } : {})
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          role: true,
          designation: true
        },
        orderBy: { fullName: 'asc' }
      }),
      prisma.employeeAttendance.findMany({
        where: {
          attendanceDate: {
            gte: startDate,
            lte: endDate
          },
          ...(employeeId ? { employeeId } : {})
        },
        include: {
          shiftMaster: true
        }
      })
    ]);

    // Build matrix and employee metrics
    const employeeSummaries = employees.map((emp) => {
      const empRecords = attendanceRecords.filter((r) => r.employeeId === emp.id);
      const dayMap: Record<number, any> = {};

      let presentCount = 0;
      let lateCount = 0;
      let absentCount = 0;
      let halfDayCount = 0;
      let leaveCount = 0;
      let weeklyOffCount = 0;
      let totalMinutes = 0;
      let totalOvertimeMins = 0;
      let approvedOvertimeMins = 0;

      for (let day = 1; day <= daysInMonth; day++) {
        const currentDate = new Date(Date.UTC(year, month - 1, day));
        const record = empRecords.find(
          (r) => new Date(r.attendanceDate).getUTCDate() === day
        );

        if (record) {
          dayMap[day] = {
            status: record.status,
            workingDurationMinutes: record.workingDurationMinutes || 0,
            lateMinutes: record.lateMinutes || 0,
            overtimeMinutes: record.overtimeMinutes || 0,
            approvedOvertimeMinutes: record.approvedOvertimeMinutes || 0,
            shiftName: record.shiftMaster?.name
          };

          totalMinutes += record.workingDurationMinutes || 0;
          totalOvertimeMins += record.overtimeMinutes || 0;
          approvedOvertimeMins += record.approvedOvertimeMinutes || 0;

          if (record.status === 'PRESENT') presentCount++;
          else if (record.status === 'LATE') lateCount++;
          else if (record.status === 'ABSENT') absentCount++;
          else if (record.status === 'HALF_DAY') halfDayCount++;
          else if (record.status === 'LEAVE' || record.status === 'ON_LEAVE') leaveCount++;
          else if (record.status === 'WEEKLY_OFF') weeklyOffCount++;
        } else {
          // If Sunday, treat as weekly off by default if no record
          const isSunday = currentDate.getUTCDay() === 0;
          dayMap[day] = {
            status: isSunday ? 'WEEKLY_OFF' : 'NOT_MARKED',
            workingDurationMinutes: 0
          };
          if (isSunday) weeklyOffCount++;
        }
      }

      // Total working days excluding weekly off
      const standardWorkingDays = Math.max(1, daysInMonth - weeklyOffCount);
      // Effective present days: present + late + halfDay*0.5
      const effectivePresent = presentCount + lateCount + halfDayCount * 0.5;
      const attendancePercentage = +(
        Math.min(100, (effectivePresent / standardWorkingDays) * 100)
      ).toFixed(1);

      return {
        employee: emp,
        days: dayMap,
        metrics: {
          daysInMonth,
          workingDays: standardWorkingDays,
          presentDays: presentCount,
          lateDays: lateCount,
          absentDays: absentCount,
          halfDays: halfDayCount,
          leaveDays: leaveCount,
          weeklyOffDays: weeklyOffCount,
          totalWorkingHours: +(totalMinutes / 60).toFixed(2),
          totalOvertimeHours: +(totalOvertimeMins / 60).toFixed(2),
          approvedOvertimeHours: +(approvedOvertimeMins / 60).toFixed(2),
          attendancePercentage
        }
      };
    });

    return {
      month,
      year,
      daysInMonth,
      employees: employeeSummaries
    };
  }

  /**
   * Correct attendance with manager authorization and audit log
   */
  public async correctAttendance(params: AttendanceCorrectionParams) {
    const { attendanceId, managerId, status, checkInTime, checkOutTime, overtimeMinutes, approvedOvertimeMinutes, reason } = params;

    if (!reason || reason.trim().length === 0) {
      throw new BadRequestError('Correction reason is mandatory for attendance audits');
    }

    const current = await prisma.employeeAttendance.findUnique({
      where: { id: attendanceId }
    });

    if (!current) {
      throw new NotFoundError('Attendance record not found');
    }

    // Determine updated values
    const newStatus = status || current.status;
    const newCheckIn = checkInTime ? new Date(checkInTime) : current.checkInTime;
    const newCheckOut = checkOutTime !== undefined ? (checkOutTime ? new Date(checkOutTime) : null) : current.checkOutTime;

    let workingDurationMinutes = current.workingDurationMinutes;
    if (newCheckIn && newCheckOut) {
      workingDurationMinutes = Math.max(0, Math.round((newCheckOut.getTime() - newCheckIn.getTime()) / 60000));
    }

    const newOvertimeMinutes = overtimeMinutes !== undefined ? overtimeMinutes : current.overtimeMinutes;
    const newApprovedOvertime = approvedOvertimeMinutes !== undefined ? approvedOvertimeMinutes : current.approvedOvertimeMinutes;

    // Use transaction to create immutable correction log and update record
    const result = await prisma.$transaction(async (tx) => {
      const correctionLog = await tx.attendanceCorrectionLog.create({
        data: {
          attendanceId,
          correctedById: managerId,
          previousStatus: current.status,
          newStatus,
          previousCheckIn: current.checkInTime,
          newCheckIn,
          previousCheckOut: current.checkOutTime,
          newCheckOut,
          previousOvertimeMinutes: current.overtimeMinutes,
          newOvertimeMinutes,
          reason
        }
      });

      const updated = await tx.employeeAttendance.update({
        where: { id: attendanceId },
        data: {
          status: newStatus,
          checkInTime: newCheckIn,
          checkOutTime: newCheckOut,
          workingDurationMinutes,
          overtimeMinutes: newOvertimeMinutes,
          approvedOvertimeMinutes: newApprovedOvertime,
          verifiedById: managerId,
          verifiedAt: new Date()
        },
        include: {
          employee: true,
          shiftMaster: true,
          corrections: {
            include: { correctedBy: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' }
          }
        }
      });

      return updated;
    });

    return result;
  }

  /**
   * Overtime approval
   */
  public async approveOvertime(attendanceId: string, managerId: string, approvedMinutes: number, remarks?: string) {
    const current = await prisma.employeeAttendance.findUnique({
      where: { id: attendanceId }
    });
    if (!current) {
      throw new NotFoundError('Attendance record not found');
    }

    const updated = await prisma.employeeAttendance.update({
      where: { id: attendanceId },
      data: {
        approvedOvertimeMinutes: approvedMinutes,
        overtimeApprovedById: managerId,
        overtimeApprovedAt: new Date(),
        remarks: remarks ? `${current.remarks ? current.remarks + '; ' : ''}OT Approved: ${approvedMinutes}m` : current.remarks
      },
      include: {
        employee: true,
        overtimeApprovedBy: { select: { fullName: true } }
      }
    });

    return updated;
  }

  /**
   * Create or update rotational schedule
   */
  public async createSchedule(params: ScheduleCreateParams) {
    const { employeeId, shiftMasterId, effectiveDate, endDate, dayOfWeek, isRotational, rotationFrequency, assignedById } = params;

    const effDate = this.normalizeDate(effectiveDate);
    const end = endDate ? this.normalizeDate(endDate) : null;

    const schedule = await prisma.employeeSchedule.create({
      data: {
        employeeId,
        shiftMasterId,
        effectiveDate: effDate,
        endDate: end,
        dayOfWeek: dayOfWeek !== undefined ? dayOfWeek : null,
        isRotational: Boolean(isRotational),
        rotationFrequency: rotationFrequency || 'WEEKLY',
        assignedById,
        status: 'ACTIVE'
      },
      include: {
        employee: { select: { id: true, fullName: true, role: true } },
        shiftMaster: true,
        assignedBy: { select: { id: true, fullName: true } }
      }
    });

    return schedule;
  }

  /**
   * Get employee schedules
   */
  public async getSchedules(employeeId?: string) {
    return await prisma.employeeSchedule.findMany({
      where: {
        ...(employeeId ? { employeeId } : {}),
        status: 'ACTIVE'
      },
      include: {
        employee: { select: { id: true, fullName: true, role: true } },
        shiftMaster: true,
        assignedBy: { select: { id: true, fullName: true } }
      },
      orderBy: { effectiveDate: 'desc' }
    });
  }

  /**
   * Deactivate schedule
   */
  public async deactivateSchedule(id: string) {
    return await prisma.employeeSchedule.update({
      where: { id },
      data: { status: 'INACTIVE' }
    });
  }

  /**
   * Apply Leave Request
   */
  public async applyLeave(params: LeaveApplyParams) {
    const { employeeId, leaveType, startDate, endDate, reason } = params;

    const start = this.normalizeDate(startDate);
    const end = this.normalizeDate(endDate);

    if (end < start) {
      throw new BadRequestError('End date cannot be earlier than start date');
    }

    const diffMs = end.getTime() - start.getTime();
    const totalDays = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;

    const leave = await prisma.leaveRequest.create({
      data: {
        employeeId,
        leaveType,
        startDate: start,
        endDate: end,
        totalDays,
        reason,
        status: 'PENDING'
      },
      include: {
        employee: { select: { id: true, fullName: true, role: true } }
      }
    });

    return leave;
  }

  /**
   * List Leave Requests
   */
  public async getLeaveRequests(status?: LeaveStatus, employeeId?: string) {
    return await prisma.leaveRequest.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(employeeId ? { employeeId } : {})
      },
      include: {
        employee: { select: { id: true, fullName: true, phone: true, role: true } },
        approvedBy: { select: { id: true, fullName: true } }
      },
      orderBy: { appliedAt: 'desc' }
    });
  }

  /**
   * Approve or reject leave
   */
  public async processLeaveRequest(
    leaveRequestId: string,
    managerId: string,
    status: 'APPROVED' | 'REJECTED',
    rejectionReason?: string
  ) {
    const leave = await prisma.leaveRequest.findUnique({
      where: { id: leaveRequestId }
    });

    if (!leave) {
      throw new NotFoundError('Leave request not found');
    }

    if (leave.status !== 'PENDING') {
      throw new BadRequestError(`Leave request is already ${leave.status}`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const processed = await tx.leaveRequest.update({
        where: { id: leaveRequestId },
        data: {
          status,
          approvedById: managerId,
          approvedAt: new Date(),
          rejectionReason: status === 'REJECTED' ? rejectionReason || null : null
        },
        include: { employee: true, approvedBy: true }
      });

      // If approved, upsert attendance records with status LEAVE for each day in date range
      if (status === 'APPROVED') {
        const curDate = new Date(leave.startDate);
        const endDate = new Date(leave.endDate);

        while (curDate <= endDate) {
          const dayDate = new Date(curDate);
          await tx.employeeAttendance.upsert({
            where: {
              employeeId_attendanceDate: {
                employeeId: leave.employeeId,
                attendanceDate: dayDate
              }
            },
            update: {
              status: 'LEAVE',
              remarks: `Approved Leave (${leave.leaveType}): ${leave.reason}`,
              verifiedById: managerId
            },
            create: {
              employeeId: leave.employeeId,
              attendanceDate: dayDate,
              status: 'LEAVE',
              remarks: `Approved Leave (${leave.leaveType}): ${leave.reason}`,
              verifiedById: managerId
            }
          });
          curDate.setDate(curDate.getDate() + 1);
        }
      }

      return processed;
    });

    return updated;
  }

  /**
   * Employee attendance history
   */
  public async getEmployeeAttendanceHistory(employeeId: string, limit = 60) {
    const [records, leaveRequests] = await Promise.all([
      prisma.employeeAttendance.findMany({
        where: { employeeId },
        include: {
          shiftMaster: true,
          shiftSession: {
            select: { id: true, status: true, shiftDate: true }
          },
          verifiedBy: { select: { fullName: true } },
          overtimeApprovedBy: { select: { fullName: true } },
          corrections: {
            include: { correctedBy: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' }
          }
        },
        orderBy: { attendanceDate: 'desc' },
        take: limit
      }),
      prisma.leaveRequest.findMany({
        where: { employeeId },
        orderBy: { appliedAt: 'desc' },
        take: 20
      })
    ]);

    return { records, leaveRequests };
  }

  /**
   * Attendance Reports: Late arrivals, Absences, Overtime
   */
  public async getReports(type: 'LATE' | 'ABSENT' | 'OVERTIME' | 'SUMMARY', startDate?: string, endDate?: string) {
    const start = startDate ? this.normalizeDate(startDate) : new Date(Date.now() - 30 * 86400000);
    const end = endDate ? this.normalizeDate(endDate) : new Date();

    const baseWhere: any = {
      attendanceDate: {
        gte: start,
        lte: end
      }
    };

    if (type === 'LATE') {
      baseWhere.OR = [{ isLate: true }, { status: 'LATE' }, { lateMinutes: { gt: 0 } }];
    } else if (type === 'ABSENT') {
      baseWhere.status = 'ABSENT';
    } else if (type === 'OVERTIME') {
      baseWhere.OR = [{ overtimeMinutes: { gt: 0 } }, { approvedOvertimeMinutes: { gt: 0 } }];
    }

    const records = await prisma.employeeAttendance.findMany({
      where: baseWhere,
      include: {
        employee: {
          select: { id: true, fullName: true, phone: true, role: true, designation: true }
        },
        shiftMaster: true,
        overtimeApprovedBy: { select: { fullName: true } }
      },
      orderBy: { attendanceDate: 'desc' }
    });

    return {
      type,
      startDate: start,
      endDate: end,
      totalCount: records.length,
      records
    };
  }
}

export const attendanceService = new AttendanceService();
