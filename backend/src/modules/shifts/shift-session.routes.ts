import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ValidationError, ConflictError, ForbiddenError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { DiscrepancyService } from '../discrepancies/discrepancy.service.js';

const router = Router();
router.use(authMiddleware);

// --- SCHEMAS ---

const openConfirmSchema = z.object({
  body: z.object({
    shiftSessionId: z.string().uuid().optional(),
    shiftMasterId: z.string().uuid().optional(),
    managerOverride: z.boolean().optional(),
    managerOverrideReason: z.string().optional(),
    managerOverrideId: z.string().uuid().optional(),
    openingReadings: z.array(
      z.object({
        nozzleId: z.string().uuid(),
        openingMeter: z.number().nonnegative('Opening reading cannot be negative'),
        isMismatch: z.boolean().optional(),
        mismatchReason: z.string().optional(),
        isMeterReset: z.boolean().optional(),
        resetReason: z.string().optional(),
        suggestedOpeningMeter: z.number().optional()
      })
    ).min(1, 'At least one nozzle opening reading must be confirmed')
  })
});

const submitReadingsSchema = z.object({
  body: z.object({
    readings: z.array(
      z.object({
        nozzleId: z.string().uuid(),
        closingMeter: z.number().nonnegative('Closing reading cannot be negative'),
        testingLiters: z.number().nonnegative('Testing liters cannot be negative').default(0),
        isRolloverApproved: z.boolean().optional(),
        revisionReason: z.string().optional()
      })
    ).min(1, 'Readings array cannot be empty')
  })
});

const paymentTransactionSchema = z.object({
  body: z.object({
    paymentMode: z.enum(['CASH', 'UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'FLEET_CARD', 'CREDIT_UDHAAR', 'OTHER']),
    amount: z.number().positive('Payment amount must be greater than zero'),
    referenceNumber: z.string().optional().nullable(),
    notes: z.string().optional().nullable()
  })
});

const submitShiftSchema = z.object({
  body: z.object({
    cashInHand: z.number().nonnegative('Cash in hand cannot be negative').optional().default(0),
    openingFloat: z.number().nonnegative().optional().default(0),
    cashDrops: z.number().nonnegative().optional().default(0),
    cashRefunds: z.number().nonnegative().optional().default(0),
    denominations: z.array(
      z.object({
        value: z.number().int().positive(),
        type: z.enum(['NOTE', 'COIN']),
        count: z.number().int().nonnegative()
      })
    ).optional(),
    workerRemarks: z.string().optional().nullable()
  })
});

const denominationConfigSchema = z.object({
  body: z.object({
    value: z.number().int().positive('Denomination value must be positive'),
    type: z.enum(['NOTE', 'COIN']),
    label: z.string().min(1, 'Denomination label is required'),
    displayOrder: z.number().int().default(0),
    isActive: z.boolean().default(true)
  })
});

const cashReconciliationSchema = z.object({
  body: z.object({
    openingFloat: z.number().nonnegative().optional().default(0),
    cashDrops: z.number().nonnegative().optional().default(0),
    cashRefunds: z.number().nonnegative().optional().default(0),
    denominations: z.array(
      z.object({
        value: z.number().int().positive(),
        type: z.enum(['NOTE', 'COIN']),
        count: z.number().int().nonnegative()
      })
    ).min(1, 'At least one denomination entry is required'),
    workerRemarks: z.string().optional().nullable()
  })
});

const verifyCashReconciliationSchema = z.object({
  body: z.object({
    status: z.enum(['VERIFIED', 'REJECTED']),
    managerRemarks: z.string().optional().nullable()
  })
});

const rejectShiftSchema = z.object({
  body: z.object({
    rejectionReason: z.string().min(3, 'A clear reason for shift rejection is required')
  })
});

// ------------------------------------------------------------------
// 1. WORKER LOGIN CONTEXT & SHIFT ELIGIBILITY
// ------------------------------------------------------------------

// GET /api/v1/shifts/worker-context
router.get('/worker-context', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workerId = req.user!.id;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [employee, initialSession, attendance] = await Promise.all([
      prisma.user.findUnique({
        where: { id: workerId },
        select: {
          id: true,
          fullName: true,
          role: true,
          designation: true,
          shiftAssignments: {
            include: { shift: true }
          }
        }
      }),
      prisma.shiftSession.findFirst({
        where: {
          status: { in: ['SCHEDULED', 'STARTED', 'REJECTED'] }
        },
        include: {
          shiftMaster: true,
          workerAssignments: {
            include: { dispenser: true }
          },
          readings: {
            include: {
              nozzle: {
                include: {
                  fuelType: true,
                  dispenser: true,
                  tank: { select: { id: true, name: true, identifier: true, fuelTypeId: true } }
                }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.employeeAttendance.findFirst({
        where: {
          employeeId: workerId,
          attendanceDate: today
        },
        select: { status: true, checkInTime: true }
      })
    ]);

    if (!employee) {
      throw new NotFoundError('Employee record not found');
    }

    let currentSession: any = initialSession;

    // If no active session exists, find the default active shift master to initiate one
    if (!currentSession) {
      const activeMaster = await prisma.shiftMaster.findFirst({
        where: { status: 'ACTIVE' },
        orderBy: { startTime: 'asc' }
      });

      if (!activeMaster) {
        throw new NotFoundError('No active shift master is configured in the system');
      }

      currentSession = await prisma.shiftSession.create({
        data: {
          shiftMasterId: activeMaster.id,
          shiftDate: today,
          status: 'SCHEDULED',
          openedById: workerId
        },
        include: {
          shiftMaster: true,
          workerAssignments: {
            include: { dispenser: true }
          },
          readings: {
            include: {
              nozzle: {
                include: {
                  fuelType: true,
                  dispenser: true,
                  tank: { select: { id: true, name: true, identifier: true, fuelTypeId: true } }
                }
              }
            }
          }
        }
      });
    }

    // 3. Find assigned machines and nozzles for this worker
    let workerMachines = currentSession.workerAssignments.filter((wa: any) => wa.attendantId === workerId);

    // If no explicit session assignment, default to all active machines so worker is never blocked
    if (workerMachines.length === 0) {
      const allActiveMachines = await prisma.dispenserUnit.findMany({
        where: { status: 'ACTIVE' },
        include: {
          nozzles: {
            where: { status: 'ACTIVE' },
            select: { id: true }
          }
        }
      });

      // Create automatic assignments concurrently
      await Promise.all(
        allActiveMachines.map((m) =>
          prisma.shiftSessionWorkerAssignment.upsert({
            where: {
              shiftSessionId_attendantId_dispenserId: {
                shiftSessionId: currentSession.id,
                attendantId: workerId,
                dispenserId: m.id
              }
            },
            update: {
              nozzleIds: m.nozzles.map((n) => n.id)
            },
            create: {
              shiftSessionId: currentSession.id,
              attendantId: workerId,
              dispenserId: m.id,
              nozzleIds: m.nozzles.map((n) => n.id)
            }
          })
        )
      );

      // Re-fetch current session with assignments
      currentSession = await prisma.shiftSession.findUnique({
        where: { id: currentSession.id },
        include: {
          shiftMaster: true,
          workerAssignments: {
            include: { dispenser: true }
          },
          readings: {
            include: {
              nozzle: {
                include: {
                  fuelType: true,
                  dispenser: true,
                  tank: { select: { id: true, name: true, identifier: true, fuelTypeId: true } }
                }
              }
            }
          }
        }
      });
    }

    // 4. Determine nozzles assigned to worker
    const assignedNozzleIds = (currentSession?.workerAssignments || [])
      .filter((wa: any) => wa.attendantId === workerId)
      .flatMap((wa: any) => wa.nozzleIds);

    // 5. Fetch all active nozzles (slim tank projection)
    const allNozzles = await prisma.nozzle.findMany({
      where: {
        ...(assignedNozzleIds.length > 0 ? { id: { in: assignedNozzleIds } } : {}),
        status: 'ACTIVE'
      },
      include: {
        fuelType: true,
        dispenser: true,
        tank: { select: { id: true, name: true, identifier: true, currentStockLiters: true } }
      },
      orderBy: [{ dispenser: { machineNumber: 'asc' } }, { nozzleNumber: 'asc' }]
    });

    // 6. Batch-load latest pending & approved readings across all nozzles in 2 queries (eliminates 2*N N+1 queries)
    const activeNozzleIds = allNozzles.map((n) => n.id);
    const excludeCurrent = currentSession?.id ? { shiftSessionId: { not: currentSession.id } } : {};

    const [pendingList, approvedList] = activeNozzleIds.length > 0
      ? await Promise.all([
          prisma.nozzleShiftReading.findMany({
            where: {
              nozzleId: { in: activeNozzleIds },
              ...excludeCurrent,
              shiftSession: { status: { in: ['SUBMITTED', 'UNDER_VERIFICATION'] } }
            },
            select: {
              nozzleId: true,
              shiftSessionId: true,
              attendantId: true,
              closingMeter: true,
              createdAt: true,
              shiftSession: {
                select: {
                  status: true,
                  shiftMaster: { select: { name: true } }
                }
              },
              attendant: { select: { id: true, fullName: true } }
            },
            orderBy: { createdAt: 'desc' }
          }),
          prisma.nozzleShiftReading.findMany({
            where: {
              nozzleId: { in: activeNozzleIds },
              ...excludeCurrent,
              shiftSession: { status: { in: ['APPROVED', 'CLOSED'] } }
            },
            select: {
              nozzleId: true,
              shiftSessionId: true,
              attendantId: true,
              closingMeter: true,
              createdAt: true,
              shiftSession: {
                select: {
                  status: true,
                  approvedAt: true,
                  closedAt: true,
                  shiftMaster: { select: { name: true } }
                }
              },
              attendant: { select: { id: true, fullName: true } }
            },
            orderBy: [{ shiftSession: { approvedAt: 'desc' } }, { createdAt: 'desc' }]
          })
        ])
      : [[], []];

    const pendingMap = new Map<string, (typeof pendingList)[number]>();
    for (const item of pendingList) {
      if (!pendingMap.has(item.nozzleId)) pendingMap.set(item.nozzleId, item);
    }

    const approvedMap = new Map<string, (typeof approvedList)[number]>();
    for (const item of approvedList) {
      if (!approvedMap.has(item.nozzleId)) approvedMap.set(item.nozzleId, item);
    }

    const nozzleChecklist = allNozzles.map((nozzle) => {
      const pendingReading = pendingMap.get(nozzle.id) || null;
      const lastApprovedReading = approvedMap.get(nozzle.id) || null;

      const previousWorkerName = lastApprovedReading
        ? lastApprovedReading.attendant.fullName
        : pendingReading
        ? pendingReading.attendant.fullName
        : 'Initial Setup';
      const previousShiftName = lastApprovedReading
        ? lastApprovedReading.shiftSession.shiftMaster.name
        : pendingReading
        ? pendingReading.shiftSession.shiftMaster.name
        : 'Initial Setup';
      const previousClosingReading = lastApprovedReading
        ? Number(lastApprovedReading.closingMeter)
        : Number(nozzle.currentMeterReading);
      const suggestedMeter = previousClosingReading;

      const handoverData = {
        previousWorkerId: lastApprovedReading?.attendantId || null,
        previousWorkerName,
        previousShiftId: lastApprovedReading?.shiftSessionId || null,
        previousShiftName,
        previousShiftStatus: lastApprovedReading?.shiftSession.status || null,
        previousClosingReading,
        suggestedOpeningReading: suggestedMeter,
        currentWorkerId: employee.id,
        currentWorkerName: employee.fullName,
        currentShiftName: currentSession?.shiftMaster?.name || 'Assigned Shift',
        isPreviousShiftPendingApproval: Boolean(pendingReading),
        pendingShiftSessionId: pendingReading?.shiftSessionId || null,
        pendingShiftName: pendingReading?.shiftSession.shiftMaster.name || null,
        pendingWorkerName: pendingReading?.attendant.fullName || null,
        lastApprovedAt: lastApprovedReading?.shiftSession.approvedAt || lastApprovedReading?.shiftSession.closedAt || null
      };

      const existingReading = currentSession?.readings.find((r: any) => r.nozzleId === nozzle.id);

      if (existingReading && existingReading.openingConfirmed) {
        return {
          nozzleId: nozzle.id,
          nozzleNumber: nozzle.nozzleNumber,
          machineNumber: nozzle.dispenser.machineNumber,
          dispenserId: nozzle.dispenser.id,
          fuelName: nozzle.fuelType.name,
          fuelCode: nozzle.fuelType.code,
          fuelPrice: Number(nozzle.fuelType.currentPrice),
          tankName: nozzle.tank.name,
          tankIdentifier: nozzle.tank.identifier,
          suggestedOpeningMeter: Number(existingReading.openingMeter),
          openingConfirmed: existingReading.openingConfirmed,
          openingConfirmedAt: existingReading.openingConfirmedAt,
          currentClosingMeter: Number(existingReading.closingMeter),
          testingLiters: Number(existingReading.testingLiters),
          meterDifference: Number(existingReading.meterDifference),
          netDispensedLiters: Number(existingReading.netDispensedLiters),
          grossAmount: Number(existingReading.grossAmount),
          handover: handoverData
        };
      }

      return {
        nozzleId: nozzle.id,
        nozzleNumber: nozzle.nozzleNumber,
        machineNumber: nozzle.dispenser.machineNumber,
        dispenserId: nozzle.dispenser.id,
        fuelName: nozzle.fuelType.name,
        fuelCode: nozzle.fuelType.code,
        fuelPrice: Number(nozzle.fuelType.currentPrice),
        tankName: nozzle.tank.name,
        tankIdentifier: nozzle.tank.identifier,
        suggestedOpeningMeter: suggestedMeter,
        openingConfirmed: false,
        openingConfirmedAt: null,
        currentClosingMeter: suggestedMeter,
        testingLiters: 0,
        meterDifference: 0,
        netDispensedLiters: 0,
        grossAmount: 0,
        handover: handoverData
      };
    });

    return sendSuccess(
      res,
      {
        employee: {
          id: employee.id,
          fullName: employee.fullName,
          role: employee.role,
          designation: employee.designation
        },
        shiftSession: currentSession,
        attendanceStatus: attendance ? attendance.status : 'NOT_MARKED',
        checkInTime: attendance ? attendance.checkInTime : null,
        assignedNozzles: nozzleChecklist
      },
      'Worker shift context loaded'
    );
  } catch (error) {
    next(error);
  }
});

// ------------------------------------------------------------------
// 2. OPENING READING CONFIRMATION & ATTENDANCE RECORD
// ------------------------------------------------------------------

// POST /api/v1/shifts/open-confirm
router.post(
  '/open-confirm',
  validate(openConfirmSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.user!.id;
      const { shiftSessionId, openingReadings, managerOverride, managerOverrideReason, managerOverrideId } = req.body;

      let session = null;
      if (shiftSessionId) {
        session = await prisma.shiftSession.findUnique({ where: { id: shiftSessionId } });
      } else {
        session = await prisma.shiftSession.findFirst({
          where: { status: { in: ['SCHEDULED', 'STARTED', 'REJECTED'] } },
          orderBy: { createdAt: 'desc' }
        });
      }

      if (!session) {
        throw new NotFoundError('Active shift session not found');
      }

      const now = new Date();
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const isManagerOrOwner = req.user!.role === 'MANAGER' || req.user!.role === 'OWNER';
      const hasManagerAuth = Boolean(managerOverride || managerOverrideId || isManagerOrOwner);

      // Execute in a transaction: validate handover rules, confirm opening readings & mark attendance
      await prisma.$transaction(async (tx) => {
        // Record or update readings
        for (const item of openingReadings) {
          const nozzle = await tx.nozzle.findUnique({
            where: { id: item.nozzleId },
            include: { fuelType: true, dispenser: true }
          });

          if (!nozzle) continue;

          // 1. Check if previous shift for this nozzle is pending approval
          const pendingReading = await tx.nozzleShiftReading.findFirst({
            where: {
              nozzleId: item.nozzleId,
              shiftSessionId: { not: session!.id },
              shiftSession: {
                status: { in: ['SUBMITTED', 'UNDER_VERIFICATION'] }
              }
            },
            include: {
              shiftSession: { include: { shiftMaster: true } }
            }
          });

          if (pendingReading && !hasManagerAuth) {
            throw new ValidationError(
              `Previous shift (${pendingReading.shiftSession.shiftMaster.name}) for nozzle ${nozzle.nozzleNumber} is pending manager approval. Please wait for manager approval or provide manager override.`
            );
          }

          // 2. Fetch last approved closing reading for this nozzle
          const lastApprovedReading = await tx.nozzleShiftReading.findFirst({
            where: {
              nozzleId: item.nozzleId,
              shiftSessionId: { not: session!.id },
              shiftSession: {
                status: { in: ['APPROVED', 'CLOSED'] }
              }
            },
            orderBy: [{ shiftSession: { approvedAt: 'desc' } }, { createdAt: 'desc' }]
          });

          const expectedReading = lastApprovedReading
            ? Number(lastApprovedReading.closingMeter)
            : Number(nozzle.currentMeterReading);

          // 3. Meter Reset Authorization
          if (item.isMeterReset) {
            if (!item.resetReason || item.resetReason.trim().length === 0) {
              throw new ValidationError(
                `Authorized meter reset for ${nozzle.nozzleNumber} requires a valid reset reason (e.g. dispenser replacement).`
              );
            }
            if (!hasManagerAuth) {
              throw new ForbiddenError(
                `Meter reset for ${nozzle.nozzleNumber} requires Manager or Owner authorization.`
              );
            }
          }

          // 4. Mismatch Validation
          const diff = Math.round((item.openingMeter - expectedReading) * 1000) / 1000;
          const isMismatch = Math.abs(diff) > 0.001 && !item.isMeterReset;

          if (isMismatch && !item.mismatchReason && !hasManagerAuth) {
            throw new ValidationError(
              `Reading mismatch on ${nozzle.nozzleNumber}: Entered reading (${item.openingMeter.toFixed(3)}) differs from previous approved closing (${expectedReading.toFixed(3)}) by ${diff > 0 ? '+' : ''}${diff.toFixed(3)}. A reason is required.`
            );
          }

          // 5. Upsert Nozzle Shift Reading
          await tx.nozzleShiftReading.upsert({
            where: {
              shiftSessionId_nozzleId: {
                shiftSessionId: session!.id,
                nozzleId: item.nozzleId
              }
            },
            update: {
              openingMeter: item.openingMeter,
              openingConfirmed: true,
              openingConfirmedAt: now,
              openingConfirmedById: workerId,
              pricePerLiter: nozzle.fuelType.currentPrice
            },
            create: {
              shiftSessionId: session!.id,
              nozzleId: item.nozzleId,
              attendantId: workerId,
              openingMeter: item.openingMeter,
              openingConfirmed: true,
              openingConfirmedAt: now,
              openingConfirmedById: workerId,
              closingMeter: item.openingMeter, // Initial default until closing
              testingLiters: 0,
              meterDifference: 0,
              netDispensedLiters: 0,
              pricePerLiter: nozzle.fuelType.currentPrice,
              grossAmount: 0
            }
          });

          // 6. Record immutable handover audit entry
          await tx.shiftHandoverLog.create({
            data: {
              nozzleId: item.nozzleId,
              fromSessionId: lastApprovedReading?.shiftSessionId || null,
              toSessionId: session!.id,
              outgoingWorkerId: lastApprovedReading?.attendantId || null,
              incomingWorkerId: workerId,
              previousClosingMeter: expectedReading,
              suggestedOpeningMeter: expectedReading,
              actualOpeningMeter: item.openingMeter,
              isMismatch,
              mismatchDiff: isMismatch ? diff : 0,
              mismatchReason: item.mismatchReason || null,
              isMeterReset: Boolean(item.isMeterReset),
              resetReason: item.resetReason || null,
              managerOverrideId: hasManagerAuth
                ? (managerOverrideId || (isManagerOrOwner ? workerId : null))
                : null,
              overrideReason: managerOverrideReason || null,
              handoverTimestamp: now
            }
          });
        }

        // Advance session status to STARTED if SCHEDULED
        if (session!.status === 'SCHEDULED' || session!.status === 'REJECTED') {
          await tx.shiftSession.update({
            where: { id: session!.id },
            data: {
              status: 'STARTED',
              startedAt: now
            }
          });
        }

        // Separate Attendance Record
        await tx.employeeAttendance.upsert({
          where: {
            employeeId_attendanceDate: {
              employeeId: workerId,
              attendanceDate: today
            }
          },
          update: {
            shiftSessionId: session!.id,
            checkInTime: now,
            status: 'PRESENT'
          },
          create: {
            shiftSessionId: session!.id,
            employeeId: workerId,
            attendanceDate: today,
            checkInTime: now,
            status: 'PRESENT'
          }
        });

        // Audit log
        await tx.auditLog.create({
          data: {
            entityName: 'ShiftSession',
            entityId: session!.id,
            action: 'OPENING_CONFIRMED',
            newData: { confirmedBy: workerId, confirmedCount: openingReadings.length },
            userId: workerId
          }
        });
      });

      return sendSuccess(res, { sessionId: session.id }, 'Opening readings confirmed successfully. Shift is active.');
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 2B. SHIFT HANDOVER AUDIT & MANAGER OVERRIDE ENDPOINTS
// ------------------------------------------------------------------

// GET /api/v1/shifts/handover/logs - List historical shift handover records
router.get('/handover/logs', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { nozzleId, workerId, toSessionId, fromSessionId, isMismatch } = req.query;

    const logs = await prisma.shiftHandoverLog.findMany({
      where: {
        ...(nozzleId ? { nozzleId: String(nozzleId) } : {}),
        ...(toSessionId ? { toSessionId: String(toSessionId) } : {}),
        ...(fromSessionId ? { fromSessionId: String(fromSessionId) } : {}),
        ...(isMismatch !== undefined ? { isMismatch: isMismatch === 'true' } : {}),
        ...(workerId
          ? {
              OR: [
                { incomingWorkerId: String(workerId) },
                { outgoingWorkerId: String(workerId) }
              ]
            }
          : {})
      },
      include: {
        nozzle: {
          include: { dispenser: true, fuelType: true }
        },
        fromSession: {
          include: { shiftMaster: true }
        },
        toSession: {
          include: { shiftMaster: true }
        },
        outgoingWorker: {
          select: { id: true, fullName: true, role: true }
        },
        incomingWorker: {
          select: { id: true, fullName: true, role: true }
        },
        managerOverride: {
          select: { id: true, fullName: true, role: true }
        }
      },
      orderBy: { handoverTimestamp: 'desc' },
      take: 100
    });

    return sendSuccess(res, logs, 'Shift handover logs retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/shifts/handover/manager-override - Manager resolves handover exception
const managerOverrideSchema = z.object({
  body: z.object({
    shiftSessionId: z.string().uuid(),
    nozzleId: z.string().uuid(),
    reason: z.string().min(3, 'A clear reason for the manager override is required'),
    approvedOpeningMeter: z.number().nonnegative(),
    isMeterReset: z.boolean().optional()
  })
});

router.post(
  '/handover/manager-override',
  requireRole('MANAGER', 'OWNER'),
  validate(managerOverrideSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const managerId = req.user!.id;
      const { shiftSessionId, nozzleId, reason, approvedOpeningMeter, isMeterReset } = req.body;

      const nozzle = await prisma.nozzle.findUnique({
        where: { id: nozzleId },
        include: { fuelType: true }
      });
      if (!nozzle) throw new NotFoundError('Nozzle not found');

      const session = await prisma.shiftSession.findUnique({
        where: { id: shiftSessionId }
      });
      if (!session) throw new NotFoundError('Shift session not found');

      const lastApproved = await prisma.nozzleShiftReading.findFirst({
        where: {
          nozzleId,
          shiftSession: { status: { in: ['APPROVED', 'CLOSED'] } }
        },
        orderBy: [{ shiftSession: { approvedAt: 'desc' } }, { createdAt: 'desc' }]
      });

      const prevClosing = lastApproved ? Number(lastApproved.closingMeter) : Number(nozzle.currentMeterReading);
      const diff = Math.round((approvedOpeningMeter - prevClosing) * 1000) / 1000;
      const isMismatch = Math.abs(diff) > 0.001 && !isMeterReset;
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        await tx.nozzleShiftReading.upsert({
          where: {
            shiftSessionId_nozzleId: {
              shiftSessionId,
              nozzleId
            }
          },
          update: {
            openingMeter: approvedOpeningMeter,
            openingConfirmed: true,
            openingConfirmedAt: now,
            openingConfirmedById: managerId
          },
          create: {
            shiftSessionId,
            nozzleId,
            attendantId: session.openedById,
            openingMeter: approvedOpeningMeter,
            openingConfirmed: true,
            openingConfirmedAt: now,
            openingConfirmedById: managerId,
            closingMeter: approvedOpeningMeter,
            testingLiters: 0,
            meterDifference: 0,
            netDispensedLiters: 0,
            pricePerLiter: nozzle.fuelType.currentPrice,
            grossAmount: 0
          }
        });

        await tx.shiftHandoverLog.create({
          data: {
            nozzleId,
            fromSessionId: lastApproved?.shiftSessionId || null,
            toSessionId: shiftSessionId,
            outgoingWorkerId: lastApproved?.attendantId || null,
            incomingWorkerId: session.openedById,
            previousClosingMeter: prevClosing,
            suggestedOpeningMeter: prevClosing,
            actualOpeningMeter: approvedOpeningMeter,
            isMismatch,
            mismatchDiff: isMismatch ? diff : 0,
            mismatchReason: reason,
            isMeterReset: Boolean(isMeterReset),
            resetReason: isMeterReset ? reason : null,
            managerOverrideId: managerId,
            overrideReason: reason,
            handoverTimestamp: now
          }
        });
      });

      return sendSuccess(res, { success: true }, 'Manager handover override applied successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 2C. CONFIGURABLE CURRENCY DENOMINATIONS
// ------------------------------------------------------------------

// GET /api/v1/shifts/denominations - List active currency notes and coins
router.get('/denominations', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const denominations = await prisma.currencyDenomination.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { value: 'desc' }]
    });
    return sendSuccess(res, denominations, 'Active currency denominations retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/shifts/denominations - Admin/Manager configures denomination
router.post(
  '/denominations',
  requireRole('MANAGER', 'OWNER'),
  validate(denominationConfigSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { value, type, label, displayOrder, isActive } = req.body;
      const denomination = await prisma.currencyDenomination.upsert({
        where: { value_type: { value, type } },
        update: { label, displayOrder, isActive },
        create: { value, type, label, displayOrder, isActive }
      });
      return sendSuccess(res, denomination, 'Currency denomination configured successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 3. CLOSING READINGS ENTRY & CALCULATION ENGINE
// ------------------------------------------------------------------

// POST /api/v1/shifts/:id/readings
router.post(
  '/:id/readings',
  validate(submitReadingsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const workerId = req.user!.id;
      const { readings } = req.body;

      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: { readings: true }
      });

      if (!session) {
        throw new NotFoundError('Shift session not found');
      }

      if (['CLOSED'].includes(session.status)) {
        throw new ConflictError('Cannot modify readings for a closed and locked shift session');
      }

      const updatedReadings = [];

      for (const item of readings) {
        const existing = await prisma.nozzleShiftReading.findUnique({
          where: {
            shiftSessionId_nozzleId: {
              shiftSessionId: id,
              nozzleId: item.nozzleId
            }
          },
          include: { nozzle: { include: { fuelType: true } } }
        });

        if (!existing) {
          throw new NotFoundError(`Opening reading not found for nozzle ID ${item.nozzleId}`);
        }

        const opening = Number(existing.openingMeter);
        const closing = Number(item.closingMeter);
        const testing = Number(item.testingLiters || 0);

        // Validation Rule: No negative closing
        if (closing < 0) {
          throw new ValidationError('Closing meter reading cannot be negative');
        }

        // Validation Rule: Closing >= Opening unless rollover approved
        if (closing < opening && !item.isRolloverApproved && !existing.isRolloverApproved) {
          throw new ValidationError(
            `Closing reading (${closing.toFixed(3)}) cannot be less than opening reading (${opening.toFixed(3)}) without approved rollover counter.`
          );
        }

        // Calculations
        let diff = closing - opening;
        if (closing < opening && (item.isRolloverApproved || existing.isRolloverApproved)) {
          // Wrap around assuming 99999.999 totalizer capacity
          diff = 100000.0 - opening + closing;
        }

        const netLitres = Math.max(0, diff - testing);
        const price = Number(existing.pricePerLiter || existing.nozzle.fuelType.currentPrice);
        const grossAmount = Math.round(netLitres * price * 100) / 100;

        // Track revision if closing reading or testing is updated after initial submission
        if (Number(existing.closingMeter) > 0 && Number(existing.closingMeter) !== closing) {
          await prisma.readingRevision.create({
            data: {
              readingId: existing.id,
              fieldName: 'closingMeter',
              oldValue: existing.closingMeter.toString(),
              newValue: closing.toString(),
              reason: item.revisionReason || 'Meter correction during shift reconciliation',
              changedById: workerId
            }
          });
        }

        const updated = await prisma.nozzleShiftReading.update({
          where: { id: existing.id },
          data: {
            closingMeter: closing,
            closingRecordedAt: new Date(),
            testingLiters: testing,
            meterDifference: diff,
            netDispensedLiters: netLitres,
            grossAmount,
            isRolloverApproved: item.isRolloverApproved !== undefined ? item.isRolloverApproved : existing.isRolloverApproved
          },
          include: {
            nozzle: { include: { fuelType: true, dispenser: true } }
          }
        });

        updatedReadings.push(updated);
      }

      return sendSuccess(res, updatedReadings, 'Shift meter readings recorded and calculated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 4. SHIFT PAYMENT TRANSACTIONS (MULTI-TRANSACTION, MULTI-MODE)
// ------------------------------------------------------------------

// GET /api/v1/shifts/:id/payments
router.get('/:id/payments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const payments = await prisma.shiftPaymentTransaction.findMany({
      where: { shiftSessionId: id },
      include: {
        recordedBy: {
          select: { id: true, fullName: true, role: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return sendSuccess(res, payments, 'Shift payment transactions retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/shifts/:id/payments
router.post(
  '/:id/payments',
  validate(paymentTransactionSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const workerId = req.user!.id;
      const { paymentMode, amount, referenceNumber, notes } = req.body;

      const session = await prisma.shiftSession.findUnique({ where: { id } });
      if (!session) {
        throw new NotFoundError('Shift session not found');
      }

      if (session.status === 'CLOSED') {
        throw new ConflictError('Cannot add payments to a closed shift session');
      }

      const payment = await prisma.shiftPaymentTransaction.create({
        data: {
          shiftSessionId: id,
          paymentMode,
          amount,
          referenceNumber: referenceNumber || null,
          notes: notes || null,
          recordedById: workerId
        },
        include: {
          recordedBy: { select: { fullName: true } }
        }
      });

      return sendSuccess(res, payment, 'Payment transaction recorded successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/shifts/:id/payments/:paymentId
router.delete('/:id/payments/:paymentId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id, paymentId } = req.params;
    const session = await prisma.shiftSession.findUnique({ where: { id } });
    if (!session || session.status === 'CLOSED') {
      throw new ConflictError('Cannot void payments on a closed shift session');
    }

    await prisma.shiftPaymentTransaction.delete({
      where: { id: paymentId }
    });

    return sendSuccess(res, null, 'Payment entry removed');
  } catch (error) {
    next(error);
  }
});

// ------------------------------------------------------------------
// 4B. CASH DENOMINATION COUNTING & RECONCILIATION
// ------------------------------------------------------------------

// GET /api/v1/shifts/:id/cash-reconciliation - Fetch cash reconciliation and denomination breakdown
router.get('/:id/cash-reconciliation', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const reconciliation = await prisma.shiftCashReconciliation.findUnique({
      where: { shiftSessionId: id },
      include: {
        enteredBy: { select: { id: true, fullName: true, role: true } },
        verifiedBy: { select: { id: true, fullName: true, role: true } },
        shiftSession: {
          include: { shiftMaster: true, settlement: true }
        }
      }
    });

    if (!reconciliation) {
      // Return computed expected cash live preview if not yet saved
      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: { readings: true, payments: true, creditSales: true, expenses: true }
      });

      if (!session) throw new NotFoundError('Shift session not found');

      const totalFuelSalesAmount = session.readings.reduce((sum, r) => sum + Number(r.grossAmount), 0);
      let nonCashTotal = 0;
      let otherCash = 0;
      for (const p of session.payments) {
        if (p.paymentMode !== 'CASH') nonCashTotal += Number(p.amount);
        else otherCash += Number(p.amount);
      }
      for (const cs of session.creditSales) {
        nonCashTotal += Number(cs.totalAmount);
      }
      const expensesDeducted = session.expenses
        .filter((e) => e.status === 'APPROVED')
        .reduce((sum, e) => sum + Number(e.amount), 0);
      const cashSales = Math.max(0, totalFuelSalesAmount - nonCashTotal) + otherCash;
      const expectedCash = Math.max(0, cashSales - expensesDeducted);

      return sendSuccess(
        res,
        {
          shiftSessionId: id,
          expectedCash,
          cashSales,
          cashExpenses: expensesDeducted,
          openingFloat: 0,
          cashDrops: 0,
          cashRefunds: 0,
          actualPhysicalCash: 0,
          varianceAmount: -expectedCash,
          varianceStatus: 'SHORTAGE',
          status: 'PENDING_VERIFICATION',
          denominations: []
        },
        'Expected cash preview'
      );
    }

    return sendSuccess(res, reconciliation, 'Shift cash reconciliation retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/shifts/:id/cash-reconciliation - Record physical cash denomination counting & verification
router.post(
  '/:id/cash-reconciliation',
  validate(cashReconciliationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const workerId = req.user!.id;
      const { openingFloat, cashDrops, cashRefunds, denominations, workerRemarks } = req.body;

      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: { readings: true, payments: true, creditSales: true, expenses: true }
      });
      if (!session) throw new NotFoundError('Shift session not found');

      if (session.status === 'CLOSED') {
        throw new ConflictError('Cannot modify cash reconciliation on a finalized and closed shift');
      }

      // 1. Calculations
      const totalFuelSalesAmount = session.readings.reduce((sum, r) => sum + Number(r.grossAmount), 0);
      let digitalUpi = 0;
      let debitCard = 0;
      let creditCard = 0;
      let fleetCard = 0;
      let otherCashPayments = 0;

      for (const p of session.payments) {
        const amt = Number(p.amount);
        if (p.paymentMode === 'UPI') digitalUpi += amt;
        else if (p.paymentMode === 'DEBIT_CARD') debitCard += amt;
        else if (p.paymentMode === 'CREDIT_CARD') creditCard += amt;
        else if (p.paymentMode === 'FLEET_CARD') fleetCard += amt;
        else if (p.paymentMode === 'CASH') otherCashPayments += amt;
      }

      const creditSalesAmount = session.creditSales.reduce((sum, cs) => sum + Number(cs.totalAmount), 0);
      const nonCashTotal = digitalUpi + debitCard + creditCard + fleetCard + creditSalesAmount;
      const approvedExpenses = session.expenses.filter((e) => e.status === 'APPROVED');
      const expensesDeducted = approvedExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

      const openingFloatVal = Number(openingFloat ?? 0);
      const cashDropsVal = Number(cashDrops ?? 0);
      const cashRefundsVal = Number(cashRefunds ?? 0);

      const cashSales = Math.max(0, totalFuelSalesAmount - nonCashTotal) + otherCashPayments;
      const expectedCash = Math.max(0, cashSales + openingFloatVal - cashRefundsVal - expensesDeducted - cashDropsVal);

      // 2. Physical Cash Sum from Denominations
      let actualPhysicalCash = 0;
      const denominationItems = denominations.map((d: any) => {
        const count = Math.max(0, Math.floor(d.count || 0));
        const total = count * d.value;
        actualPhysicalCash += total;
        return {
          value: d.value,
          type: d.type,
          count,
          total
        };
      });

      const varianceAmount = Math.round((actualPhysicalCash - expectedCash) * 100) / 100;
      let varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' = 'BALANCED';
      if (Math.abs(varianceAmount) < 1.0) {
        varianceStatus = 'BALANCED';
      } else if (varianceAmount > 0) {
        varianceStatus = 'SURPLUS';
      } else {
        varianceStatus = 'SHORTAGE';
      }

      if (Math.abs(varianceAmount) >= 1.0 && (!workerRemarks || workerRemarks.trim().length === 0)) {
        throw new ValidationError(
          `A cash difference exists: Physical Cash (INR ${actualPhysicalCash.toFixed(2)}) differs from Expected Cash (INR ${expectedCash.toFixed(2)}) by INR ${Math.abs(varianceAmount).toFixed(2)} (${varianceStatus}). Worker explanation remarks are required.`
        );
      }

      const now = new Date();
      const totalAccounted = actualPhysicalCash + nonCashTotal + expensesDeducted;

      const reconciliation = await prisma.$transaction(async (tx) => {
        const recon = await tx.shiftCashReconciliation.upsert({
          where: { shiftSessionId: id },
          update: {
            openingFloat: openingFloatVal,
            cashSales,
            cashRefunds: cashRefundsVal,
            cashExpenses: expensesDeducted,
            cashDrops: cashDropsVal,
            expectedCash,
            actualPhysicalCash,
            varianceAmount,
            varianceStatus,
            workerRemarks: workerRemarks || null,
            denominations: denominationItems,
            enteredById: workerId,
            enteredAt: now,
            status: 'PENDING_VERIFICATION'
          },
          create: {
            shiftSession: { connect: { id } },
            openingFloat: openingFloatVal,
            cashSales,
            cashRefunds: cashRefundsVal,
            cashExpenses: expensesDeducted,
            cashDrops: cashDropsVal,
            expectedCash,
            actualPhysicalCash,
            varianceAmount,
            varianceStatus,
            workerRemarks: workerRemarks || null,
            denominations: denominationItems,
            enteredBy: { connect: { id: workerId } },
            enteredAt: now,
            status: 'PENDING_VERIFICATION'
          },
          include: {
            enteredBy: { select: { fullName: true, role: true } }
          }
        });

        // Sync Settlement with Physical Cash Count
        await tx.shiftSettlement.upsert({
          where: { shiftSessionId: id },
          update: {
            totalFuelSalesAmount,
            grossRevenue: totalFuelSalesAmount,
            cashCollected: actualPhysicalCash,
            upiCollected: digitalUpi,
            debitCardCollected: debitCard,
            creditCardCollected: creditCard,
            fleetCardCollected: fleetCard,
            creditSalesAmount,
            expensesDeducted,
            totalAccounted,
            cashExpected: expectedCash,
            varianceAmount,
            varianceStatus,
            reconciledAt: now,
            remarks: workerRemarks
          },
          create: {
            shiftSessionId: id,
            totalFuelSalesAmount,
            grossRevenue: totalFuelSalesAmount,
            cashCollected: actualPhysicalCash,
            upiCollected: digitalUpi,
            debitCardCollected: debitCard,
            creditCardCollected: creditCard,
            fleetCardCollected: fleetCard,
            creditSalesAmount,
            expensesDeducted,
            totalAccounted,
            cashExpected: expectedCash,
            varianceAmount,
            varianceStatus,
            reconciledAt: now,
            remarks: workerRemarks
          }
        });

        return recon;
      });

      return sendSuccess(res, reconciliation, 'Cash denomination counting and reconciliation recorded successfully');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/shifts/:id/cash-reconciliation/verify - Manager verifies and approves or rejects physical cash reconciliation
router.post(
  '/:id/cash-reconciliation/verify',
  requireRole('MANAGER', 'OWNER'),
  validate(verifyCashReconciliationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;
      const { status, managerRemarks } = req.body;

      const reconciliation = await prisma.shiftCashReconciliation.findUnique({
        where: { shiftSessionId: id }
      });

      if (!reconciliation) {
        throw new NotFoundError('Cash reconciliation record not found for this shift session');
      }

      const updated = await prisma.shiftCashReconciliation.update({
        where: { shiftSessionId: id },
        data: {
          status,
          managerRemarks: managerRemarks || null,
          verifiedById: managerId,
          verifiedAt: new Date()
        },
        include: {
          enteredBy: { select: { fullName: true } },
          verifiedBy: { select: { fullName: true } }
        }
      });

      return sendSuccess(res, updated, `Cash reconciliation successfully ${status.toLowerCase()} by manager`);
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 5. SHIFT CLOSING, RECONCILIATION & SUBMISSION LIFECYCLE
// ------------------------------------------------------------------

// POST /api/v1/shifts/:id/submit - Worker submits shift with Cash In Hand
router.post(
  '/:id/submit',
  validate(submitShiftSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const workerId = req.user!.id;
      const { cashInHand, workerRemarks } = req.body;

      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: {
          readings: true,
          payments: true,
          creditSales: true,
          expenses: true
        }
      });

      if (!session) {
        throw new NotFoundError('Shift session not found');
      }

      if (session.status === 'CLOSED') {
        throw new ConflictError('This shift is already closed and finalized');
      }

      // Check that all readings have closing meters entered
      const incompleteReadings = session.readings.filter((r) => Number(r.closingMeter) <= 0);
      if (incompleteReadings.length > 0) {
        throw new ValidationError('All assigned nozzles must have closing meter readings recorded before submission.');
      }

      // 1. Total Fuel Gross Revenue
      const totalFuelSalesAmount = session.readings.reduce((sum, r) => sum + Number(r.grossAmount), 0);

      // 2. Payments Breakdown
      let digitalUpi = 0;
      let debitCard = 0;
      let creditCard = 0;
      let fleetCard = 0;
      let otherCashPayments = 0;

      for (const p of session.payments) {
        const amt = Number(p.amount);
        if (p.paymentMode === 'UPI') digitalUpi += amt;
        else if (p.paymentMode === 'DEBIT_CARD') debitCard += amt;
        else if (p.paymentMode === 'CREDIT_CARD') creditCard += amt;
        else if (p.paymentMode === 'FLEET_CARD') fleetCard += amt;
        else if (p.paymentMode === 'CASH') otherCashPayments += amt;
      }

      // 3. Credit Sales Total
      const creditSalesAmount = session.creditSales.reduce((sum, cs) => sum + Number(cs.totalAmount), 0);

      // 4. Approved Expenses Deducted from Drawer
      const approvedExpenses = session.expenses.filter((e) => e.status === 'APPROVED');
      const expensesDeducted = approvedExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

      // 5. Cash Expected = Cash Sales + Float - Refunds - Expenses - Drops
      const nonCashTotal = digitalUpi + debitCard + creditCard + fleetCard + creditSalesAmount;
      const openingFloat = Number(req.body.openingFloat || 0);
      const cashDrops = Number(req.body.cashDrops || 0);
      const cashRefunds = Number(req.body.cashRefunds || 0);
      const cashSales = Math.max(0, totalFuelSalesAmount - nonCashTotal) + otherCashPayments;
      const cashExpected = Math.max(0, cashSales + openingFloat - cashRefunds - expensesDeducted - cashDrops);

      // 6. Actual Physical Cash (From Denominations or Cash in Hand)
      let actualCashCollected = 0;
      let denominationItems: any[] = [];

      if (req.body.denominations && Array.isArray(req.body.denominations) && req.body.denominations.length > 0) {
        denominationItems = req.body.denominations.map((d: any) => {
          const count = Math.max(0, Math.floor(d.count || 0));
          const total = count * d.value;
          actualCashCollected += total;
          return {
            value: d.value,
            type: d.type,
            count,
            total
          };
        });
      } else {
        actualCashCollected = (cashInHand || 0) + otherCashPayments;
      }

      const varianceAmount = Math.round((actualCashCollected - cashExpected) * 100) / 100;
      let varianceStatus: 'BALANCED' | 'SURPLUS' | 'SHORTAGE' = 'BALANCED';
      if (Math.abs(varianceAmount) < 1.0) {
        varianceStatus = 'BALANCED';
      } else if (varianceAmount > 0) {
        varianceStatus = 'SURPLUS';
      } else {
        varianceStatus = 'SHORTAGE';
      }

      if (Math.abs(varianceAmount) >= 1.0 && (!workerRemarks || workerRemarks.trim().length === 0)) {
        throw new ValidationError(
          `A cash difference exists: Physical Cash (INR ${actualCashCollected.toFixed(2)}) differs from Expected Cash (INR ${cashExpected.toFixed(2)}) by INR ${Math.abs(varianceAmount).toFixed(2)} (${varianceStatus}). Worker explanation remarks are required.`
        );
      }

      const totalAccounted = actualCashCollected + nonCashTotal + expensesDeducted;

      // Update session status, Upsert Settlement, & Upsert Cash Reconciliation if denominations provided
      const now = new Date();
      await prisma.$transaction(async (tx) => {
        await tx.shiftSession.update({
          where: { id },
          data: {
            status: 'SUBMITTED',
            submittedAt: now,
            submittedById: workerId,
            supervisorNotes: workerRemarks || session.supervisorNotes
          }
        });

        await tx.shiftSettlement.upsert({
          where: { shiftSessionId: id },
          update: {
            totalFuelSalesAmount,
            grossRevenue: totalFuelSalesAmount,
            cashCollected: actualCashCollected,
            upiCollected: digitalUpi,
            debitCardCollected: debitCard,
            creditCardCollected: creditCard,
            fleetCardCollected: fleetCard,
            creditSalesAmount,
            expensesDeducted,
            totalAccounted,
            cashExpected,
            varianceAmount,
            varianceStatus,
            reconciledAt: now,
            remarks: workerRemarks
          },
          create: {
            shiftSessionId: id,
            totalFuelSalesAmount,
            grossRevenue: totalFuelSalesAmount,
            cashCollected: actualCashCollected,
            upiCollected: digitalUpi,
            debitCardCollected: debitCard,
            creditCardCollected: creditCard,
            fleetCardCollected: fleetCard,
            creditSalesAmount,
            expensesDeducted,
            totalAccounted,
            cashExpected,
            varianceAmount,
            varianceStatus,
            reconciledAt: now,
            remarks: workerRemarks
          }
        });

        if (denominationItems.length > 0) {
          await tx.shiftCashReconciliation.upsert({
            where: { shiftSessionId: id },
            update: {
              openingFloat,
              cashSales,
              cashRefunds,
              cashExpenses: expensesDeducted,
              cashDrops,
              expectedCash: cashExpected,
              actualPhysicalCash: actualCashCollected,
              varianceAmount,
              varianceStatus,
              workerRemarks: workerRemarks || null,
              denominations: denominationItems,
              enteredById: workerId,
              enteredAt: now,
              status: 'PENDING_VERIFICATION'
            },
            create: {
              shiftSession: { connect: { id } },
              openingFloat,
              cashSales,
              cashRefunds,
              cashExpenses: expensesDeducted,
              cashDrops,
              expectedCash: cashExpected,
              actualPhysicalCash: actualCashCollected,
              varianceAmount,
              varianceStatus,
              workerRemarks: workerRemarks || null,
              denominations: denominationItems,
              enteredBy: { connect: { id: workerId } },
              enteredAt: now,
              status: 'PENDING_VERIFICATION'
            }
          });
        }

        await tx.auditLog.create({
          data: {
            entityName: 'ShiftSession',
            entityId: id,
            action: 'SHIFT_SUBMIT',
            newData: { actualCash: actualCashCollected, cashExpected, varianceAmount, varianceStatus },
            userId: workerId
          }
        });
      });

      // Trigger automatic discrepancy detection scan immediately
      DiscrepancyService.runFullDiscrepancyScan({ shiftSessionId: id }).catch((err) =>
        console.error('Discrepancy background scan error:', err)
      );

      return sendSuccess(
        res,
        {
          shiftSessionId: id,
          status: 'SUBMITTED',
          summary: {
            totalFuelSalesAmount,
            cashCollected: actualCashCollected,
            digitalPayments: digitalUpi + debitCard + creditCard + fleetCard,
            creditSalesAmount,
            expensesDeducted,
            cashExpected,
            varianceAmount,
            varianceStatus
          }
        },
        'Shift successfully submitted for Manager Verification'
      );
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/shifts/:id/verify - Manager begins verification
router.post(
  '/:id/verify',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const session = await prisma.shiftSession.findUnique({ where: { id } });
      if (!session) throw new NotFoundError('Shift session not found');

      const updated = await prisma.shiftSession.update({
        where: { id },
        data: {
          status: 'UNDER_VERIFICATION',
          verifiedAt: new Date(),
          verifiedById: managerId
        }
      });

      return sendSuccess(res, updated, 'Shift status updated to UNDER_VERIFICATION');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/shifts/:id/approve - Manager approves shift
router.post(
  '/:id/approve',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: { readings: true }
      });
      if (!session) throw new NotFoundError('Shift session not found');

      const now = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        const s = await tx.shiftSession.update({
          where: { id },
          data: {
            status: 'APPROVED',
            approvedAt: now,
            approvedById: managerId
          }
        });

        // Mark readings as verified
        await tx.nozzleShiftReading.updateMany({
          where: { shiftSessionId: id },
          data: {
            isVerified: true,
            verifiedAt: now
          }
        });

        // Update nozzle currentMeterReading so that the approved closing reading is immediately reflected on the nozzle
        for (const r of session.readings) {
          if (Number(r.closingMeter) > 0) {
            await tx.nozzle.update({
              where: { id: r.nozzleId },
              data: {
                currentMeterReading: r.closingMeter
              }
            });
          }
        }

        return s;
      });

      return sendSuccess(res, updated, 'Shift successfully approved by manager');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/shifts/:id/reject - Manager rejects shift back for correction
router.post(
  '/:id/reject',
  requireRole('MANAGER', 'OWNER'),
  validate(rejectShiftSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;
      const { rejectionReason } = req.body;

      const session = await prisma.shiftSession.findUnique({ where: { id } });
      if (!session) throw new NotFoundError('Shift session not found');

      const updated = await prisma.shiftSession.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason,
          verifiedById: managerId
        }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'ShiftSession',
          entityId: id,
          action: 'SHIFT_REJECT',
          newData: { rejectionReason, managerId },
          userId: managerId
        }
      });

      return sendSuccess(res, updated, 'Shift rejected back to worker with correction remarks');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/shifts/:id/close - Manager / Owner locks and closes shift
router.post(
  '/:id/close',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const session = await prisma.shiftSession.findUnique({
        where: { id },
        include: {
          readings: { include: { nozzle: true } },
          settlement: true
        }
      });

      if (!session) throw new NotFoundError('Shift session not found');

      if (session.status !== 'APPROVED' && session.status !== 'UNDER_VERIFICATION') {
        throw new ConflictError('Only APPROVED or VERIFIED shifts can be officially locked and closed.');
      }

      const now = new Date();

      // Transaction: Lock shift, commit closing meters to nozzle master records, adjust tank book stock
      await prisma.$transaction(async (tx) => {
        // Update Shift Session
        await tx.shiftSession.update({
          where: { id },
          data: {
            status: 'CLOSED',
            closedAt: now,
            closedById: managerId
          }
        });

        // Update Nozzle Current Cumulative Meters & Decrement Tank Stocks
        for (const reading of session.readings) {
          const closing = Number(reading.closingMeter);
          const dispensed = Number(reading.netDispensedLiters);

          // Update nozzle master meter
          await tx.nozzle.update({
            where: { id: reading.nozzleId },
            data: { currentMeterReading: closing }
          });

          // Decrement tank stock & record in Stock Ledger
          if (reading.nozzle.tankId && dispensed > 0) {
            const updatedTank = await tx.tank.update({
              where: { id: reading.nozzle.tankId },
              data: {
                currentStockLiters: {
                  decrement: dispensed
                }
              }
            });

            await tx.stockLedger.create({
              data: {
                tankId: reading.nozzle.tankId,
                fuelTypeId: reading.nozzle.fuelTypeId,
                transactionType: 'SALES_DISPENSED',
                referenceType: 'SHIFT_SESSION',
                referenceId: session.id,
                shiftSessionId: session.id,
                quantityIn: 0.000,
                quantityOut: dispensed,
                balanceAfter: updatedTank.currentStockLiters,
                unitPrice: reading.pricePerLiter,
                description: `Shift sales dispensed from nozzle ${reading.nozzle.nozzleNumber}`,
                recordedById: managerId,
                transactionDate: now
              }
            });
          }
        }

        // Complete Attendance checkout for worker
        const workerId = session.openedById;
        await tx.employeeAttendance.updateMany({
          where: {
            shiftSessionId: id,
            checkOutTime: null
          },
          data: { checkOutTime: now }
        });

        // Audit Log
        await tx.auditLog.create({
          data: {
            entityName: 'ShiftSession',
            entityId: id,
            action: 'SHIFT_CLOSE',
            newData: { closedAt: now, closedBy: managerId },
            userId: managerId
          }
        });
      });

      return sendSuccess(res, { sessionId: id, status: 'CLOSED' }, 'Shift successfully closed and locked. Meters and tank stock synchronized.');
    } catch (error) {
      next(error);
    }
  }
);

// ------------------------------------------------------------------
// 6. SHIFT SESSIONS QUERY & DETAILS
// ------------------------------------------------------------------

// GET /api/v1/shifts/sessions - List operational shift sessions
router.get('/sessions', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, date } = req.query;

    const sessions = await prisma.shiftSession.findMany({
      where: {
        ...(status ? { status: status as any } : {}),
        ...(date ? { shiftDate: new Date(String(date)) } : {})
      },
      include: {
        shiftMaster: true,
        openedBy: { select: { id: true, fullName: true, role: true } },
        submittedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        settlement: true,
        _count: {
          select: { readings: true, payments: true, creditSales: true, expenses: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });

    return sendSuccess(res, sessions, 'Shift sessions retrieved');
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/shifts/sessions/:id - Full details
router.get('/sessions/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const session = await prisma.shiftSession.findUnique({
      where: { id },
      include: {
        shiftMaster: true,
        openedBy: { select: { id: true, fullName: true, role: true, phone: true } },
        submittedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        closedBy: { select: { id: true, fullName: true } },
        readings: {
          include: {
            nozzle: {
              include: {
                fuelType: true,
                dispenser: true,
                tank: { select: { id: true, name: true, identifier: true, currentStockLiters: true } }
              }
            },
            revisions: {
              include: { changedBy: { select: { fullName: true } } }
            }
          },
          orderBy: { nozzle: { nozzleNumber: 'asc' } }
        },
        payments: {
          include: { recordedBy: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' }
        },
        creditSales: {
          include: {
            customer: true,
            vehicle: true,
            fuelType: true,
            worker: { select: { fullName: true } }
          },
          orderBy: { createdAt: 'desc' }
        },
        expenses: {
          include: { recordedBy: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' }
        },
        settlement: true,
        cashReconciliation: {
          include: {
            enteredBy: { select: { id: true, fullName: true, role: true } },
            verifiedBy: { select: { id: true, fullName: true, role: true } }
          }
        }
      }
    });

    if (!session) {
      throw new NotFoundError('Shift session not found');
    }

    return sendSuccess(res, session, 'Shift session details retrieved');
  } catch (error) {
    next(error);
  }
});

export const shiftSessionRouter = router;
