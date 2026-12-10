import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { parsePagination } from '../../core/pagination.js';
import { NotFoundError, ValidationError, ForbiddenError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { DiscrepancyService } from './discrepancy.service.js';

const router = Router();
router.use(authMiddleware);

// ----------------------------------------------------
// VALIDATION SCHEMAS
// ----------------------------------------------------

const updateThresholdsSchema = z.object({
  body: z.object({
    maxTestingLitersPerShift: z.number().positive(),
    unusuallyHighSalesLiters: z.number().positive(),
    unusuallyLowSalesLiters: z.number().nonnegative(),
    cashVarianceWarningThreshold: z.number().nonnegative(),
    cashVarianceCriticalThreshold: z.number().positive(),
    stockDipToleranceLiters: z.number().nonnegative(),
    purchaseQuantityToleranceLiters: z.number().nonnegative(),
    shiftClosingGraceHours: z.number().nonnegative(),
    priceCalculationTolerance: z.number().nonnegative()
  })
});

const assignDiscrepancySchema = z.object({
  body: z.object({
    assignedManagerId: z.string().uuid(),
    remarks: z.string().optional()
  })
});

const updateStatusSchema = z.object({
  body: z.object({
    status: z.enum(['UNDER_REVIEW', 'RESOLVED', 'REJECTED']),
    resolutionRemarks: z.string().min(5, 'Detailed resolution remarks are required'),
    resolutionAction: z.string().optional()
  })
});

// ----------------------------------------------------
// 1. DASHBOARD SUMMARY STATS & THRESHOLDS
// ----------------------------------------------------

// GET /api/v1/discrepancies/stats - Dashboard summary metrics (aggregated in 2 groupBy queries)
router.get('/stats', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [statusSeverityGroups, categoryGroup] = await Promise.all([
      prisma.discrepancyRecord.groupBy({
        by: ['status', 'severity'],
        _count: { id: true }
      }),
      prisma.discrepancyRecord.groupBy({
        by: ['category'],
        _count: { id: true },
        where: { status: { in: ['DETECTED', 'ASSIGNED', 'UNDER_REVIEW'] } }
      })
    ]);

    const openStatuses = new Set(['DETECTED', 'ASSIGNED', 'UNDER_REVIEW']);
    let totalOpen = 0;
    let criticalAlerts = 0;
    let pendingReview = 0;
    let resolvedAlerts = 0;
    let rejectedAlerts = 0;
    let totalCount = 0;

    for (const row of statusSeverityGroups) {
      const cnt = row._count.id;
      totalCount += cnt;
      if (openStatuses.has(row.status)) {
        totalOpen += cnt;
        if (row.severity === 'CRITICAL') criticalAlerts += cnt;
      }
      if (row.status === 'UNDER_REVIEW') pendingReview += cnt;
      else if (row.status === 'RESOLVED') resolvedAlerts += cnt;
      else if (row.status === 'REJECTED') rejectedAlerts += cnt;
    }

    const categoryBreakdown: Record<string, number> = {};
    for (const c of categoryGroup) {
      categoryBreakdown[c.category] = c._count.id;
    }

    return sendSuccess(
      res,
      {
        totalOpen,
        criticalAlerts,
        pendingReview,
        resolvedAlerts,
        rejectedAlerts,
        totalCount,
        categoryBreakdown
      },
      'Discrepancy dashboard stats retrieved'
    );
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/discrepancies/thresholds - Get current configurable thresholds
router.get('/thresholds', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const thresholds = await DiscrepancyService.getThresholds();
    return sendSuccess(res, thresholds, 'Configurable thresholds retrieved');
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/discrepancies/thresholds - Admin/Owner updates thresholds
router.put(
  '/thresholds',
  requireRole('OWNER', 'MANAGER'),
  validate(updateThresholdsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const data = req.body;

      const existing = await prisma.discrepancyThresholdConfig.findFirst();
      let updated;
      if (existing) {
        updated = await prisma.discrepancyThresholdConfig.update({
          where: { id: existing.id },
          data: {
            ...data,
            updatedById: userId
          }
        });
      } else {
        updated = await prisma.discrepancyThresholdConfig.create({
          data: {
            ...data,
            updatedById: userId
          }
        });
      }

      await prisma.auditLog.create({
        data: {
          entityName: 'DiscrepancyThresholdConfig',
          entityId: updated.id,
          action: 'UPDATE_THRESHOLDS',
          newData: data,
          userId
        }
      });

      return sendSuccess(res, updated, 'Discrepancy thresholds updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// ----------------------------------------------------
// 2. AUTOMATIC SCAN TRIGGER
// ----------------------------------------------------

// POST /api/v1/discrepancies/scan - Run full automated scan
router.post('/scan', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { shiftSessionId, nozzleId, tankId, purchaseOrderId } = req.body;
    const scanResult = await DiscrepancyService.runFullDiscrepancyScan({
      shiftSessionId,
      nozzleId,
      tankId,
      purchaseOrderId
    });

    return sendSuccess(res, scanResult, 'Automated discrepancy detection scan completed');
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------
// 3. DISCREPANCY QUERY & DETAILS
// ----------------------------------------------------

// GET /api/v1/discrepancies - List discrepancies with filters
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { category, severity, status, type, shiftSessionId, workerId, startDate, endDate, search } =
      req.query;

    const where: any = {};
    if (category) where.category = category;
    if (severity) where.severity = severity;
    if (status) where.status = status;
    if (type) where.type = type;
    if (shiftSessionId) where.shiftSessionId = String(shiftSessionId);
    if (workerId) where.workerId = String(workerId);

    if (startDate || endDate) {
      where.detectedAt = {};
      if (startDate) where.detectedAt.gte = new Date(String(startDate));
      if (endDate) {
        const end = new Date(String(endDate));
        end.setHours(23, 59, 59, 999);
        where.detectedAt.lte = end;
      }
    }

    if (search) {
      const q = String(search).trim();
      where.OR = [
        { discrepancyNumber: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } }
      ];
    }

    const isPaginated = req.query.page !== undefined || req.query.paginated === 'true';
    const { page, pageSize, skip, take } = parsePagination(req, isPaginated ? 50 : 100, 100);

    const [discrepancies, total] = await Promise.all([
      prisma.discrepancyRecord.findMany({
        where,
        select: {
          id: true,
          discrepancyNumber: true,
          category: true,
          type: true,
          severity: true,
          title: true,
          description: true,
          expectedValue: true,
          actualValue: true,
          difference: true,
          status: true,
          shiftSessionId: true,
          workerId: true,
          dispenserId: true,
          nozzleId: true,
          tankId: true,
          purchaseOrderId: true,
          assignedManagerId: true,
          detectedAt: true,
          resolvedAt: true,
          worker: { select: { id: true, fullName: true, role: true } },
          assignedManager: { select: { id: true, fullName: true } },
          resolvedBy: { select: { id: true, fullName: true } },
          shiftSession: {
            select: {
              id: true,
              shiftDate: true,
              shiftMaster: { select: { name: true } }
            }
          },
          dispenser: { select: { id: true, machineNumber: true } },
          nozzle: { select: { id: true, nozzleNumber: true } },
          tank: { select: { id: true, identifier: true, name: true } },
          purchaseOrder: { select: { id: true, invoiceNumber: true } }
        },
        orderBy: [{ severity: 'desc' }, { detectedAt: 'desc' }],
        skip,
        take
      }),
      isPaginated ? prisma.discrepancyRecord.count({ where }) : Promise.resolve(0)
    ]);

    if (isPaginated) {
      return sendSuccess(
        res,
        {
          items: discrepancies,
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize))
          }
        },
        'Discrepancies retrieved'
      );
    }

    return sendSuccess(res, discrepancies, 'Discrepancies retrieved');
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/discrepancies/:id - Detailed discrepancy record with audit history
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const discrepancy = await prisma.discrepancyRecord.findUnique({
      where: { id },
      include: {
        worker: { select: { id: true, fullName: true, role: true, phone: true } },
        assignedManager: { select: { id: true, fullName: true, role: true } },
        resolvedBy: { select: { id: true, fullName: true, role: true } },
        shiftSession: {
          include: {
            shiftMaster: true,
            settlement: true,
            cashReconciliation: true
          }
        },
        dispenser: true,
        nozzle: { include: { fuelType: true } },
        tank: { include: { fuelType: true } },
        purchaseOrder: { include: { supplier: true } },
        history: {
          include: { performedBy: { select: { id: true, fullName: true, role: true } } },
          orderBy: { performedAt: 'desc' }
        }
      }
    });

    if (!discrepancy) {
      throw new NotFoundError('Discrepancy record not found');
    }

    return sendSuccess(res, discrepancy, 'Discrepancy record retrieved');
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------
// 4. DISCREPANCY WORKFLOW: ASSIGN & STATUS UPDATE
// ----------------------------------------------------

// POST /api/v1/discrepancies/:id/assign - Assign to manager
router.post(
  '/:id/assign',
  requireRole('OWNER', 'MANAGER'),
  validate(assignDiscrepancySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { assignedManagerId, remarks } = req.body;
      const performedById = req.user!.id;

      const existing = await prisma.discrepancyRecord.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Discrepancy record not found');

      const manager = await prisma.user.findUnique({ where: { id: assignedManagerId } });
      if (!manager) throw new NotFoundError('Assigned manager user not found');

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.discrepancyRecord.update({
          where: { id },
          data: {
            assignedManagerId,
            status: existing.status === 'DETECTED' ? 'ASSIGNED' : existing.status
          },
          include: { assignedManager: { select: { id: true, fullName: true } } }
        });

        await tx.discrepancyResolutionLog.create({
          data: {
            discrepancyId: id,
            action: 'ASSIGNMENT',
            fromStatus: existing.status,
            toStatus: record.status,
            remarks: remarks || `Discrepancy assigned to ${manager.fullName} for investigation.`,
            performedById
          }
        });

        // Notify assigned manager
        await tx.discrepancyNotification.create({
          data: {
            discrepancyId: id,
            recipientId: assignedManagerId,
            title: `Assigned: ${existing.title}`,
            message: `You have been assigned to investigate discrepancy ${existing.discrepancyNumber}.`,
            severity: existing.severity
          }
        });

        return record;
      });

      return sendSuccess(res, updated, 'Discrepancy assigned to manager successfully');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/discrepancies/:id/status - Update workflow status (UNDER_REVIEW, RESOLVED, REJECTED)
router.post(
  '/:id/status',
  requireRole('OWNER', 'MANAGER'),
  validate(updateStatusSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { status, resolutionRemarks, resolutionAction } = req.body;
      const performedById = req.user!.id;

      const existing = await prisma.discrepancyRecord.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Discrepancy record not found');

      // Strict Rule: Authorized human review with remarks.
      // NEVER automatically modify underlying financial, reading or stock records!
      const isClosing = status === 'RESOLVED' || status === 'REJECTED';
      const now = new Date();

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.discrepancyRecord.update({
          where: { id },
          data: {
            status,
            resolutionRemarks,
            resolutionAction: resolutionAction || (status === 'RESOLVED' ? 'AUTHORIZED_RESOLUTION' : 'DISMISSED'),
            resolvedAt: isClosing ? now : existing.resolvedAt,
            resolvedById: isClosing ? performedById : existing.resolvedById
          },
          include: {
            resolvedBy: { select: { id: true, fullName: true } },
            assignedManager: { select: { id: true, fullName: true } }
          }
        });

        await tx.discrepancyResolutionLog.create({
          data: {
            discrepancyId: id,
            action: status === 'RESOLVED' ? 'RESOLVE' : status === 'REJECTED' ? 'REJECT' : 'STATUS_CHANGE',
            fromStatus: existing.status,
            toStatus: status,
            remarks: resolutionRemarks,
            performedById
          }
        });

        await tx.auditLog.create({
          data: {
            entityName: 'DiscrepancyRecord',
            entityId: id,
            action: `DISCREPANCY_${status}`,
            newData: { status, resolutionRemarks, resolutionAction },
            userId: performedById
          }
        });

        return record;
      });

      return sendSuccess(res, updated, `Discrepancy status updated to ${status}`);
    } catch (error) {
      next(error);
    }
  }
);

// ----------------------------------------------------
// 5. IN-APP DISCREPANCY NOTIFICATIONS
// ----------------------------------------------------

// GET /api/v1/discrepancies/notifications - Get user notifications
router.get('/notifications/me', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const notifications = await prisma.discrepancyNotification.findMany({
      where: { recipientId: userId },
      orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
      take: 50,
      include: {
        discrepancy: {
          select: { id: true, discrepancyNumber: true, category: true, severity: true, status: true }
        }
      }
    });

    const unreadCount = await prisma.discrepancyNotification.count({
      where: { recipientId: userId, isRead: false }
    });

    return sendSuccess(res, { notifications, unreadCount }, 'Notifications retrieved');
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/discrepancies/notifications/:id/read - Mark one notification as read
router.patch('/notifications/:id/read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const notif = await prisma.discrepancyNotification.findFirst({
      where: { id, recipientId: userId }
    });

    if (!notif) throw new NotFoundError('Notification not found');

    const updated = await prisma.discrepancyNotification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() }
    });

    return sendSuccess(res, updated, 'Notification marked as read');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/discrepancies/notifications/mark-all-read - Mark all as read
router.post('/notifications/mark-all-read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    await prisma.discrepancyNotification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() }
    });

    return sendSuccess(res, null, 'All notifications marked as read');
  } catch (error) {
    next(error);
  }
});

export const discrepancyRouter = router;
