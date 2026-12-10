import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const createShiftSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Shift name is required (e.g. Morning Shift)'),
    startTime: z.string().regex(timeRegex, 'Start time must be HH:MM (24-hour format)'),
    endTime: z.string().regex(timeRegex, 'End time must be HH:MM (24-hour format)'),
    gracePeriodMinutes: z.number().int().nonnegative().default(15),
    breakDurationMinutes: z.number().int().nonnegative().default(30),
    isOvernight: z.boolean().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    assignedEmployeeIds: z.array(z.string().uuid()).optional()
  })
});

const updateShiftSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    startTime: z.string().regex(timeRegex).optional(),
    endTime: z.string().regex(timeRegex).optional(),
    gracePeriodMinutes: z.number().int().nonnegative().optional(),
    breakDurationMinutes: z.number().int().nonnegative().optional(),
    isOvernight: z.boolean().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    assignedEmployeeIds: z.array(z.string().uuid()).optional()
  })
});

router.use(authMiddleware);

// Mount operational shift session routes first so specific endpoints like /worker-context match
import { shiftSessionRouter } from './shift-session.routes.js';
router.use('/', shiftSessionRouter);

// Helper to determine if a shift is overnight based on start and end time
function checkIsOvernight(start: string, end: string): boolean {
  const [startH, startM] = start.split(':').map(Number);
  const [endH, endM] = end.split(':').map(Number);
  const startMin = startH * 60 + startM;
  const endMin = endH * 60 + endM;
  return endMin <= startMin;
}

// GET /api/v1/shifts - List all shifts with assigned staff
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const shifts = await prisma.shiftMaster.findMany({
      include: {
        assignedEmployees: {
          include: {
            employee: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                role: true,
                designation: true,
                status: true
              }
            }
          }
        }
      },
      orderBy: { startTime: 'asc' }
    });

    return sendSuccess(res, shifts, 'Shifts retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/shifts - Create flexible shift
router.post(
  '/',
  requireRole('OWNER', 'MANAGER'),
  validate(createShiftSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        name,
        startTime,
        endTime,
        gracePeriodMinutes,
        breakDurationMinutes,
        isOvernight,
        status,
        assignedEmployeeIds
      } = req.body;

      // Automatically deduce overnight if not explicitly provided
      const deducedOvernight = isOvernight !== undefined ? isOvernight : checkIsOvernight(startTime, endTime);

      const shift = await prisma.shiftMaster.create({
        data: {
          name,
          startTime,
          endTime,
          gracePeriodMinutes,
          breakDurationMinutes,
          isOvernight: deducedOvernight,
          status,
          assignedEmployees: assignedEmployeeIds && assignedEmployeeIds.length > 0
            ? {
                create: assignedEmployeeIds.map((empId: string) => ({
                  employeeId: empId
                }))
              }
            : undefined
        },
        include: {
          assignedEmployees: {
            include: {
              employee: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  role: true,
                  designation: true,
                  status: true
                }
              }
            }
          }
        }
      });

      return sendSuccess(res, shift, 'Shift configuration created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/shifts/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const shift = await prisma.shiftMaster.findUnique({
      where: { id },
      include: {
        assignedEmployees: {
          include: {
            employee: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                role: true,
                designation: true,
                status: true
              }
            }
          }
        }
      }
    });

    if (!shift) {
      throw new NotFoundError('Shift not found');
    }

    return sendSuccess(res, shift, 'Shift details retrieved');
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/shifts/:id
router.put(
  '/:id',
  requireRole('OWNER', 'MANAGER'),
  validate(updateShiftSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const {
        name,
        startTime,
        endTime,
        gracePeriodMinutes,
        breakDurationMinutes,
        isOvernight,
        status,
        assignedEmployeeIds
      } = req.body;

      const existing = await prisma.shiftMaster.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Shift not found');
      }

      const st = startTime || existing.startTime;
      const et = endTime || existing.endTime;
      const deducedOvernight = isOvernight !== undefined ? isOvernight : checkIsOvernight(st, et);

      // Transaction to update shift and sync assigned employees
      const updated = await prisma.$transaction(async (tx) => {
        if (assignedEmployeeIds !== undefined) {
          await tx.shiftAssignment.deleteMany({ where: { shiftId: id } });
          if (assignedEmployeeIds.length > 0) {
            await tx.shiftAssignment.createMany({
              data: assignedEmployeeIds.map((empId: string) => ({
                shiftId: id,
                employeeId: empId
              }))
            });
          }
        }

        return tx.shiftMaster.update({
          where: { id },
          data: {
            ...(name ? { name } : {}),
            ...(startTime ? { startTime } : {}),
            ...(endTime ? { endTime } : {}),
            ...(gracePeriodMinutes !== undefined ? { gracePeriodMinutes } : {}),
            ...(breakDurationMinutes !== undefined ? { breakDurationMinutes } : {}),
            isOvernight: deducedOvernight,
            ...(status ? { status } : {})
          },
          include: {
            assignedEmployees: {
              include: {
                employee: {
                  select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    role: true,
                    designation: true,
                    status: true
                  }
                }
              }
            }
          }
        });
      });

      return sendSuccess(res, updated, 'Shift configuration updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/shifts/:id/status
router.patch(
  '/:id/status',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.shiftMaster.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Shift not found');
      }

      const newStatus = existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const updated = await prisma.shiftMaster.update({
        where: { id },
        data: { status: newStatus }
      });

      return sendSuccess(res, updated, `Shift status set to ${newStatus}`);
    } catch (error) {
      next(error);
    }
  }
);

export const shiftsRouter = router;
