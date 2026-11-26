import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const createFuelSchema = z.object({
  body: z.object({
    code: z.string().min(1, 'Fuel code is required (e.g. MS, HSD)'),
    name: z.string().min(2, 'Fuel name is required'),
    densityMin: z.number().positive(),
    densityMax: z.number().positive(),
    currentPrice: z.number().positive(),
    colorHex: z.string().default('#0284c7'),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE')
  })
});

const updateFuelSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    densityMin: z.number().positive().optional(),
    densityMax: z.number().positive().optional(),
    colorHex: z.string().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional()
  })
});

const updatePriceSchema = z.object({
  body: z.object({
    newPrice: z.number().positive('New price must be a positive number'),
    reason: z.string().min(3, 'A reason for price change is required'),
    effectiveTime: z.string().datetime().optional()
  })
});

router.use(authMiddleware);

// GET /api/v1/fuels - List fuel types
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const fuels = await prisma.fuelType.findMany({
      include: {
        _count: {
          select: { tanks: true, nozzles: true }
        }
      },
      orderBy: { code: 'asc' }
    });

    return sendSuccess(res, fuels, 'Fuel types retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/fuels - Create fuel type
router.post(
  '/',
  requireRole('OWNER'),
  validate(createFuelSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { code, name, densityMin, densityMax, currentPrice, colorHex, status } = req.body;

      const existing = await prisma.fuelType.findUnique({
        where: { code: code.toUpperCase() }
      });

      if (existing) {
        throw new ConflictError(`Fuel type with code '${code}' already exists`);
      }

      const fuel = await prisma.fuelType.create({
        data: {
          code: code.toUpperCase(),
          name,
          densityMin,
          densityMax,
          currentPrice,
          colorHex,
          status
        }
      });

      // Initial price history record
      await prisma.fuelPriceHistory.create({
        data: {
          fuelTypeId: fuel.id,
          oldPrice: currentPrice,
          newPrice: currentPrice,
          effectiveTime: new Date(),
          updatedById: req.user!.id,
          reason: 'Initial fuel product creation'
        }
      });

      return sendSuccess(res, fuel, 'Fuel type created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/fuels/:id
router.put(
  '/:id',
  requireRole('OWNER', 'MANAGER'),
  validate(updateFuelSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const fuel = await prisma.fuelType.findUnique({ where: { id } });
      if (!fuel) {
        throw new NotFoundError('Fuel type not found');
      }

      const updated = await prisma.fuelType.update({
        where: { id },
        data: req.body
      });

      return sendSuccess(res, updated, 'Fuel type updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/fuels/:id/status
router.patch(
  '/:id/status',
  requireRole('OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const fuel = await prisma.fuelType.findUnique({ where: { id } });
      if (!fuel) {
        throw new NotFoundError('Fuel type not found');
      }

      const newStatus = fuel.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const updated = await prisma.fuelType.update({
        where: { id },
        data: { status: newStatus }
      });

      return sendSuccess(res, updated, `Fuel type status changed to ${newStatus}`);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/fuels/prices/history - Complete price audit trail
router.get('/prices/history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { fuelTypeId } = req.query;

    const history = await prisma.fuelPriceHistory.findMany({
      where: fuelTypeId ? { fuelTypeId: String(fuelTypeId) } : {},
      include: {
        fuelType: {
          select: { id: true, code: true, name: true, colorHex: true }
        },
        updatedBy: {
          select: { id: true, fullName: true, role: true }
        }
      },
      orderBy: { effectiveTime: 'desc' },
      take: 100
    });

    return sendSuccess(res, history, 'Price history records retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/fuels/:id/price - Change petrol/diesel rate with history audit
router.post(
  '/:id/price',
  requireRole('OWNER', 'MANAGER'),
  validate(updatePriceSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { newPrice, reason, effectiveTime } = req.body;

      const fuel = await prisma.fuelType.findUnique({ where: { id } });
      if (!fuel) {
        throw new NotFoundError('Fuel type not found');
      }

      const oldPrice = Number(fuel.currentPrice);
      const effectiveDate = effectiveTime ? new Date(effectiveTime) : new Date();

      // Execute transaction: update current fuel price and append historical audit log
      const [updatedFuel, priceRecord] = await prisma.$transaction([
        prisma.fuelType.update({
          where: { id },
          data: { currentPrice: newPrice }
        }),
        prisma.fuelPriceHistory.create({
          data: {
            fuelTypeId: id,
            oldPrice,
            newPrice,
            effectiveTime: effectiveDate,
            updatedById: req.user!.id,
            reason
          },
          include: {
            fuelType: { select: { code: true, name: true } },
            updatedBy: { select: { fullName: true, role: true } }
          }
        }),
        prisma.auditLog.create({
          data: {
            entityName: 'FuelPriceHistory',
            entityId: id,
            action: 'PRICE_CHANGE',
            previousData: { price: oldPrice },
            newData: { price: newPrice, reason },
            userId: req.user!.id
          }
        })
      ]);

      return sendSuccess(
        res,
        {
          fuel: updatedFuel,
          priceHistory: priceRecord
        },
        `Fuel rate for ${fuel.name} updated to ₹${newPrice.toFixed(2)}/L`
      );
    } catch (error) {
      next(error);
    }
  }
);

export const fuelsRouter = router;
