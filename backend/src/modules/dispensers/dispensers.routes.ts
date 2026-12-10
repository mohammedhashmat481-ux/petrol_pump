import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const createDispenserSchema = z.object({
  body: z.object({
    machineNumber: z.string().min(1, 'Machine number/name is required (e.g. Machine 1, DU-01)'),
    makeModel: z.string().optional().nullable(),
    serialNumber: z.string().optional().nullable(),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE')
  })
});

const updateDispenserSchema = z.object({
  body: z.object({
    machineNumber: z.string().min(1).optional(),
    makeModel: z.string().optional().nullable(),
    serialNumber: z.string().optional().nullable(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional()
  })
});

const createNozzleSchema = z.object({
  body: z.object({
    dispenserId: z.string().uuid('Valid Dispenser ID required'),
    nozzleNumber: z.string().min(1, 'Nozzle number is required (e.g. Petrol Nozzle 1)'),
    fuelTypeId: z.string().uuid('Valid Fuel Type ID required'),
    tankId: z.string().uuid('Valid Tank ID required'),
    currentMeterReading: z.number().nonnegative('Meter reading must be positive').default(0),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE')
  })
});

const updateNozzleSchema = z.object({
  body: z.object({
    nozzleNumber: z.string().min(1).optional(),
    fuelTypeId: z.string().uuid().optional(),
    tankId: z.string().uuid().optional(),
    currentMeterReading: z.number().nonnegative().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional()
  })
});

router.use(authMiddleware);

// --- DISPENSER MACHINES ---

// GET /api/v1/dispensers - List all dispensing machines with their nozzles
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const dispensers = await prisma.dispenserUnit.findMany({
      include: {
        nozzles: {
          include: {
            fuelType: { select: { id: true, code: true, name: true, currentPrice: true, colorHex: true } },
            tank: { select: { id: true, identifier: true, name: true, currentStockLiters: true, capacityLiters: true } }
          },
          orderBy: { nozzleNumber: 'asc' }
        }
      },
      orderBy: { machineNumber: 'asc' }
    });

    return sendSuccess(res, dispensers, 'Dispenser machines retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/dispensers - Add machine
router.post(
  '/',
  requireRole('OWNER', 'MANAGER'),
  validate(createDispenserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { machineNumber, makeModel, serialNumber, status } = req.body;

      const existing = await prisma.dispenserUnit.findUnique({
        where: { machineNumber }
      });

      if (existing) {
        throw new ConflictError(`Machine '${machineNumber}' already exists`);
      }

      const dispenser = await prisma.dispenserUnit.create({
        data: {
          machineNumber,
          makeModel,
          serialNumber,
          status
        }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'DispenserUnit',
          entityId: dispenser.id,
          action: 'CREATE',
          newData: dispenser as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, dispenser, 'Dispenser machine created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/dispensers/:id
router.put(
  '/:id',
  requireRole('OWNER', 'MANAGER'),
  validate(updateDispenserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.dispenserUnit.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Machine not found');
      }

      const updated = await prisma.dispenserUnit.update({
        where: { id },
        data: req.body
      });

      return sendSuccess(res, updated, 'Dispenser machine updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/dispensers/:id/status
router.patch(
  '/:id/status',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.dispenserUnit.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Machine not found');
      }

      const newStatus = existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const updated = await prisma.dispenserUnit.update({
        where: { id },
        data: { status: newStatus }
      });

      return sendSuccess(res, updated, `Dispenser machine status set to ${newStatus}`);
    } catch (error) {
      next(error);
    }
  }
);

// --- NOZZLES ---

// GET /api/v1/dispensers/nozzles/all - List all nozzles directly
router.get('/nozzles/all', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const nozzles = await prisma.nozzle.findMany({
      include: {
        dispenser: true,
        fuelType: true,
        tank: {
          select: { id: true, identifier: true, name: true, currentStockLiters: true, capacityLiters: true }
        }
      },
      orderBy: [{ dispenser: { machineNumber: 'asc' } }, { nozzleNumber: 'asc' }]
    });

    return sendSuccess(res, nozzles, 'Nozzles list retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/dispensers/nozzles - Create nozzle
router.post(
  '/nozzles',
  requireRole('OWNER', 'MANAGER'),
  validate(createNozzleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { dispenserId, nozzleNumber, fuelTypeId, tankId, currentMeterReading, status } = req.body;

      // Verify machine, fuel, and tank exist
      const [machine, fuel, tank] = await Promise.all([
        prisma.dispenserUnit.findUnique({ where: { id: dispenserId } }),
        prisma.fuelType.findUnique({ where: { id: fuelTypeId } }),
        prisma.tank.findUnique({ where: { id: tankId } })
      ]);

      if (!machine) throw new NotFoundError('Dispenser machine not found');
      if (!fuel) throw new NotFoundError('Fuel type not found');
      if (!tank) throw new NotFoundError('Tank not found');

      // Check if tank fuel matches nozzle fuel
      if (tank.fuelTypeId !== fuelTypeId) {
        throw new ConflictError(`Mismatch: Tank '${tank.name}' is configured for another fuel type.`);
      }

      const existing = await prisma.nozzle.findUnique({
        where: {
          dispenserId_nozzleNumber: { dispenserId, nozzleNumber }
        }
      });

      if (existing) {
        throw new ConflictError(`Nozzle '${nozzleNumber}' already exists on this machine`);
      }

      const nozzle = await prisma.nozzle.create({
        data: {
          dispenserId,
          nozzleNumber,
          fuelTypeId,
          tankId,
          currentMeterReading,
          status
        },
        include: {
          dispenser: true,
          fuelType: true,
          tank: true
        }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'Nozzle',
          entityId: nozzle.id,
          action: 'CREATE',
          newData: nozzle as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, nozzle, 'Nozzle created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/dispensers/nozzles/:id
router.put(
  '/nozzles/:id',
  requireRole('OWNER', 'MANAGER'),
  validate(updateNozzleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.nozzle.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Nozzle not found');
      }

      const updated = await prisma.nozzle.update({
        where: { id },
        data: req.body,
        include: {
          dispenser: true,
          fuelType: true,
          tank: true
        }
      });

      return sendSuccess(res, updated, 'Nozzle updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/dispensers/nozzles/:id/status
router.patch(
  '/nozzles/:id/status',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const existing = await prisma.nozzle.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError('Nozzle not found');
      }

      const newStatus = existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const updated = await prisma.nozzle.update({
        where: { id },
        data: { status: newStatus }
      });

      return sendSuccess(res, updated, `Nozzle status updated to ${newStatus}`);
    } catch (error) {
      next(error);
    }
  }
);

export const dispensersRouter = router;
