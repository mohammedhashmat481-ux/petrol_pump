import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const dipChartItemSchema = z.object({
  dipMm: z.number().nonnegative(),
  volumeLiters: z.number().nonnegative()
});

const createTankSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Tank name is required'),
    identifier: z.string().min(2, 'Tank identifier required (e.g. T-01)'),
    fuelTypeId: z.string().uuid('Valid fuel type ID required'),
    capacityLiters: z.number().positive('Capacity must be greater than zero'),
    minimumStockLiters: z.number().nonnegative('Minimum stock level must be positive'),
    currentStockLiters: z.number().nonnegative().default(0),
    status: z.enum(['ACTIVE', 'INACTIVE', 'CALIBRATING']).default('ACTIVE'),
    dipCalibrationChart: z.array(dipChartItemSchema).optional()
  })
});

const updateTankSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    fuelTypeId: z.string().uuid().optional(),
    capacityLiters: z.number().positive().optional(),
    minimumStockLiters: z.number().nonnegative().optional(),
    currentStockLiters: z.number().nonnegative().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'CALIBRATING']).optional(),
    dipCalibrationChart: z.array(dipChartItemSchema).optional()
  })
});

router.use(authMiddleware);

// GET /api/v1/tanks - List all tanks with connected fuel types and nozzles
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const tanks = await prisma.tank.findMany({
      include: {
        fuelType: {
          select: { id: true, code: true, name: true, currentPrice: true, colorHex: true }
        },
        nozzles: {
          select: {
            id: true,
            nozzleNumber: true,
            currentMeterReading: true,
            status: true,
            dispenser: {
              select: { id: true, machineNumber: true }
            }
          }
        }
      },
      orderBy: { identifier: 'asc' }
    });

    return sendSuccess(res, tanks, 'Tanks retrieved successfully');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/tanks - Admin dynamically adds a new tank
router.post(
  '/',
  requireRole('OWNER', 'MANAGER'),
  validate(createTankSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        name,
        identifier,
        fuelTypeId,
        capacityLiters,
        minimumStockLiters,
        currentStockLiters,
        status,
        dipCalibrationChart
      } = req.body;

      const existing = await prisma.tank.findUnique({
        where: { identifier: identifier.toUpperCase() }
      });

      if (existing) {
        throw new ConflictError(`Tank with identifier '${identifier}' already exists`);
      }

      const fuelType = await prisma.fuelType.findUnique({ where: { id: fuelTypeId } });
      if (!fuelType) {
        throw new NotFoundError('Selected fuel type not found');
      }

      const tank = await prisma.tank.create({
        data: {
          name,
          identifier: identifier.toUpperCase(),
          fuelTypeId,
          capacityLiters,
          minimumStockLiters,
          currentStockLiters: currentStockLiters || 0,
          status,
          dipCalibrationChart: dipCalibrationChart || null
        },
        include: {
          fuelType: true
        }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'Tank',
          entityId: tank.id,
          action: 'CREATE',
          newData: tank as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, tank, 'Fuel tank created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/tanks/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const tank = await prisma.tank.findUnique({
      where: { id },
      include: {
        fuelType: true,
        nozzles: {
          include: {
            dispenser: true
          }
        }
      }
    });

    if (!tank) {
      throw new NotFoundError('Tank not found');
    }

    return sendSuccess(res, tank, 'Tank details retrieved');
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/tanks/:id
router.put(
  '/:id',
  requireRole('OWNER', 'MANAGER'),
  validate(updateTankSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.tank.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Tank not found');
      }

      const updated = await prisma.tank.update({
        where: { id },
        data: req.body,
        include: { fuelType: true }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'Tank',
          entityId: id,
          action: 'UPDATE',
          previousData: existing as any,
          newData: updated as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, updated, 'Tank updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/tanks/:id/status
router.patch(
  '/:id/status',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!['ACTIVE', 'INACTIVE', 'CALIBRATING'].includes(status)) {
        throw new ConflictError('Invalid status. Allowed: ACTIVE, INACTIVE, CALIBRATING');
      }

      const tank = await prisma.tank.update({
        where: { id },
        data: { status }
      });

      return sendSuccess(res, tank, `Tank status updated to ${status}`);
    } catch (error) {
      next(error);
    }
  }
);

export const tanksRouter = router;
