import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ValidationError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { calculateVolumeFromDip, DipPoint } from './dip-calculator.js';

const router = Router();
router.use(authMiddleware);

const createDipReadingSchema = z.object({
  body: z.object({
    tankId: z.string().uuid('Valid tankId is required'),
    readingDate: z.string().min(10, 'Valid date (YYYY-MM-DD) is required'),
    dipMm: z.number().min(0, 'DIP measurement must be 0 or positive'),
    waterDipMm: z.number().min(0).default(0),
    readingSource: z.enum(['MANUAL_DIP', 'ATG_AUTOMATED']).default('MANUAL_DIP'),
    atgDeviceId: z.string().optional().nullable(),
    atgTemperature: z.number().optional().nullable(),
    remarks: z.string().optional().nullable()
  })
});

const createAdjustmentSchema = z.object({
  body: z.object({
    tankId: z.string().uuid('Valid tankId is required'),
    adjustmentType: z.enum(['GAIN', 'LOSS']),
    volumeLiters: z.number().positive('Adjustment volume must be positive'),
    reason: z.string().min(3, 'Detailed justification reason is required')
  })
});

const calculateDipPreviewSchema = z.object({
  body: z.object({
    dipMm: z.number().min(0, 'DIP measurement must be 0 or positive')
  })
});

// GET /api/v1/stock/summary - Tank-wise current inventory, expected vs physical stock, and alerts
router.get('/summary', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [tanks, todayMovementsGrouped] = await Promise.all([
      prisma.tank.findMany({
        orderBy: { identifier: 'asc' },
        select: {
          id: true,
          name: true,
          identifier: true,
          fuelTypeId: true,
          capacityLiters: true,
          minimumStockLiters: true,
          currentStockLiters: true,
          status: true,
          fuelType: true,
          dipReadings: {
            orderBy: { readingDate: 'desc' },
            take: 1
          }
        }
      }),
      prisma.stockLedger.groupBy({
        by: ['tankId', 'transactionType'],
        where: { transactionDate: { gte: startOfToday } },
        _sum: { quantityIn: true, quantityOut: true }
      })
    ]);

    const movementMap = new Map<
      string,
      { purchasedQty: number; soldQty: number; testingQty: number; adjustmentsQty: number }
    >();

    for (const row of todayMovementsGrouped) {
      let entry = movementMap.get(row.tankId);
      if (!entry) {
        entry = { purchasedQty: 0, soldQty: 0, testingQty: 0, adjustmentsQty: 0 };
        movementMap.set(row.tankId, entry);
      }
      const qtyIn = Number(row._sum.quantityIn || 0);
      const qtyOut = Number(row._sum.quantityOut || 0);

      if (row.transactionType === 'PURCHASE_RECEIPT') {
        entry.purchasedQty += qtyIn;
      } else if (row.transactionType === 'SALES_DISPENSED') {
        entry.soldQty += qtyOut;
      } else if (row.transactionType === 'TESTING_RETURN') {
        entry.testingQty += qtyIn;
      } else if (row.transactionType === 'ADJUSTMENT_GAIN') {
        entry.adjustmentsQty += qtyIn;
      } else if (row.transactionType === 'ADJUSTMENT_LOSS') {
        entry.adjustmentsQty -= qtyOut;
      }
    }

    const summaries = tanks.map((tank) => {
      const capacity = Number(tank.capacityLiters);
      const minimum = Number(tank.minimumStockLiters);
      const currentStock = Number(tank.currentStockLiters);
      const fillPercentage = capacity > 0 ? Math.round((currentStock / capacity) * 10000) / 100 : 0;
      const isLowStock = currentStock <= minimum;

      const mov = movementMap.get(tank.id) || {
        purchasedQty: 0,
        soldQty: 0,
        testingQty: 0,
        adjustmentsQty: 0
      };

      const openingStock = currentStock - mov.purchasedQty + mov.soldQty - mov.adjustmentsQty;
      const expectedClosingStock = openingStock + mov.purchasedQty - mov.soldQty + mov.adjustmentsQty;

      const latestDip = tank.dipReadings[0] || null;
      const actualPhysicalStock = latestDip ? Number(latestDip.actualPhysicalStock) : currentStock;
      const variance = actualPhysicalStock - expectedClosingStock;

      return {
        tankId: tank.id,
        tankName: tank.name,
        identifier: tank.identifier,
        fuelType: tank.fuelType,
        capacityLiters: capacity,
        minimumStockLiters: minimum,
        currentStockLiters: currentStock,
        fillPercentage,
        isLowStock,
        openingStock: Math.max(0, openingStock),
        purchasedQuantity: mov.purchasedQty,
        netFuelSold: mov.soldQty,
        testingQuantity: mov.testingQty,
        approvedAdjustments: mov.adjustmentsQty,
        expectedClosingStock: Math.max(0, expectedClosingStock),
        actualPhysicalStock,
        stockVariance: Math.round(variance * 1000) / 1000,
        latestDipReading: latestDip
      };
    });

    return sendSuccess(res, summaries);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/stock/ledger - Comprehensive stock movements ledger
router.get('/ledger', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { tankId, fuelTypeId, transactionType, limit = '50', page = '1' } = req.query;

    const where: any = {};
    if (tankId) where.tankId = tankId as string;
    if (fuelTypeId) where.fuelTypeId = fuelTypeId as string;
    if (transactionType) where.transactionType = transactionType as any;

    const take = Math.min(parseInt(limit as string, 10) || 50, 100);
    const skip = ((parseInt(page as string, 10) || 1) - 1) * take;

    const [entries, total] = await Promise.all([
      prisma.stockLedger.findMany({
        where,
        take,
        skip,
        orderBy: { transactionDate: 'desc' },
        include: {
          tank: {
            select: { id: true, name: true, identifier: true, fuelTypeId: true, status: true }
          },
          fuelType: true,
          recordedBy: { select: { id: true, fullName: true, role: true } },
          purchaseOrder: { select: { invoiceNumber: true, tankerNumber: true } }
        }
      }),
      prisma.stockLedger.count({ where })
    ]);

    return sendSuccess(res, {
      entries,
      pagination: {
        total,
        page: parseInt(page as string, 10) || 1,
        limit: take,
        totalPages: Math.ceil(total / take)
      }
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/stock/tanks/:id/calibrate-dip - Utility for live DIP-to-volume calculator preview
router.post(
  '/tanks/:id/calibrate-dip',
  validate(calculateDipPreviewSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { dipMm } = req.body;

      const tank = await prisma.tank.findUnique({ where: { id } });
      if (!tank) throw new NotFoundError('Tank not found');

      const chart = (tank.dipCalibrationChart as any as DipPoint[]) || null;
      const volumeLiters = calculateVolumeFromDip(Number(dipMm), Number(tank.capacityLiters), chart);

      return sendSuccess(res, {
        tankId: tank.id,
        identifier: tank.identifier,
        dipMm,
        convertedVolumeLiters: volumeLiters,
        capacityLiters: Number(tank.capacityLiters),
        hasCalibrationChart: Boolean(chart && chart.length >= 2)
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/stock/dip-readings - List physical tank DIP readings
router.get('/dip-readings', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { tankId, limit } = req.query;

    const where: any = {};
    if (tankId) where.tankId = tankId as string;

    const take = Math.min(Math.max(parseInt(String(limit || '100'), 10) || 100, 1), 200);

    const readings = await prisma.tankDipReading.findMany({
      where,
      orderBy: { readingDate: 'desc' },
      take,
      include: {
        tank: {
          select: {
            id: true,
            name: true,
            identifier: true,
            capacityLiters: true,
            currentStockLiters: true,
            fuelType: true
          }
        },
        enteredBy: { select: { id: true, fullName: true, role: true } },
        verifiedBy: { select: { id: true, fullName: true } }
      }
    });

    return sendSuccess(res, readings);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/stock/dip-readings - Record tank DIP measurement and reconciliation audit
router.post(
  '/dip-readings',
  validate(createDipReadingSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const {
        tankId,
        readingDate,
        dipMm,
        waterDipMm,
        readingSource,
        atgDeviceId,
        atgTemperature,
        remarks
      } = req.body;

      // Fetch tank & today's movements in parallel (DB aggregation)
      const dateObj = new Date(readingDate);
      const startOfDay = new Date(dateObj);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(dateObj);
      endOfDay.setHours(23, 59, 59, 999);

      const [tank, movementGroups] = await Promise.all([
        prisma.tank.findUnique({
          where: { id: tankId },
          include: { fuelType: true }
        }),
        prisma.stockLedger.groupBy({
          by: ['transactionType'],
          where: {
            tankId,
            transactionDate: { gte: startOfDay, lte: endOfDay }
          },
          _sum: { quantityIn: true, quantityOut: true }
        })
      ]);
      if (!tank) throw new NotFoundError('Tank not found');

      // Convert DIP reading to volume via non-linear calibration chart
      const chart = (tank.dipCalibrationChart as any as DipPoint[]) || null;
      const physicalVolumeLiters = calculateVolumeFromDip(
        Number(dipMm),
        Number(tank.capacityLiters),
        chart
      );

      let receipts = 0;
      let sales = 0;
      let testing = 0;
      let adjustments = 0;

      for (const m of movementGroups) {
        const qtyIn = Number(m._sum.quantityIn || 0);
        const qtyOut = Number(m._sum.quantityOut || 0);

        if (m.transactionType === 'PURCHASE_RECEIPT') receipts += qtyIn;
        else if (m.transactionType === 'SALES_DISPENSED') sales += qtyOut;
        else if (m.transactionType === 'TESTING_RETURN') testing += qtyIn;
        else if (m.transactionType === 'ADJUSTMENT_GAIN') adjustments += qtyIn;
        else if (m.transactionType === 'ADJUSTMENT_LOSS') adjustments -= qtyOut;
      }

      const currentStock = Number(tank.currentStockLiters);
      const bookOpening = Math.max(0, currentStock - receipts + sales - adjustments);
      const expectedClosing = bookOpening + receipts - sales + adjustments;
      const variance = physicalVolumeLiters - expectedClosing;

      const reading = await prisma.tankDipReading.create({
        data: {
          tankId,
          readingDate: dateObj,
          dipMm,
          waterDipMm: waterDipMm || 0,
          convertedVolumeLiters: physicalVolumeLiters,
          bookOpeningStock: bookOpening,
          bookReceipts: receipts,
          bookSales: sales,
          bookTesting: testing,
          bookAdjustments: adjustments,
          expectedClosingStock: expectedClosing,
          actualPhysicalStock: physicalVolumeLiters,
          varianceLiters: variance,
          readingSource: readingSource || 'MANUAL_DIP',
          atgDeviceId: atgDeviceId || null,
          atgTemperature: atgTemperature || null,
          remarks: remarks || null,
          enteredById: userId,
          isAdjustmentApplied: false
        },
        include: {
          tank: { include: { fuelType: true } },
          enteredBy: { select: { id: true, fullName: true } }
        }
      });

      return sendSuccess(res, reading, 'DIP reading recorded and physical variance computed', 201);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/stock/dip-readings/:id/verify - Manager verifies DIP reading
router.post(
  '/dip-readings/:id/verify',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const reading = await prisma.tankDipReading.findUnique({ where: { id } });
      if (!reading) throw new NotFoundError('DIP reading not found');

      const updated = await prisma.tankDipReading.update({
        where: { id },
        data: {
          verifiedById: managerId,
          verifiedAt: new Date()
        }
      });

      return sendSuccess(res, updated, 'DIP reading verified by manager');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/stock/dip-readings/:id/reconcile - Apply DIP variance to tank stock & ledger
router.post(
  '/dip-readings/:id/reconcile',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const reading = await prisma.tankDipReading.findUnique({
        where: { id },
        include: { tank: true }
      });
      if (!reading) throw new NotFoundError('DIP reading not found');

      if (reading.isAdjustmentApplied) {
        throw new ConflictError('Reconciliation has already been applied for this DIP reading.');
      }

      const physicalVolume = Number(reading.actualPhysicalStock);
      const currentTankStock = Number(reading.tank.currentStockLiters);
      const diff = physicalVolume - currentTankStock;

      const result = await prisma.$transaction(async (tx: any) => {
        // 1. Mark reading reconciled
        const updatedReading = await tx.tankDipReading.update({
          where: { id },
          data: {
            isAdjustmentApplied: true,
            verifiedById: managerId,
            verifiedAt: new Date()
          }
        });

        // 2. Set tank stock to physical volume
        const updatedTank = await tx.tank.update({
          where: { id: reading.tankId },
          data: { currentStockLiters: physicalVolume }
        });

        // 3. Create StockLedger entry
        await tx.stockLedger.create({
          data: {
            tankId: reading.tankId,
            fuelTypeId: reading.tank.fuelTypeId,
            transactionType: 'DIP_RECONCILIATION',
            referenceType: 'DIP_READING',
            referenceId: reading.id,
            quantityIn: diff > 0 ? diff : 0,
            quantityOut: diff < 0 ? Math.abs(diff) : 0,
            balanceAfter: physicalVolume,
            description: `DIP physical calibration reconciliation (Reading: ${reading.dipMm}mm, Variance: ${diff.toFixed(3)}L)`,
            recordedById: managerId
          }
        });

        return { updatedReading, updatedTank };
      });

      return sendSuccess(res, result, 'Tank physical stock successfully reconciled with DIP reading');
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/stock/adjustments - List stock adjustment requests
router.get('/adjustments', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const take = Math.min(Math.max(parseInt(String(req.query.limit || '100'), 10) || 100, 1), 200);
    const adjustments = await prisma.stockAdjustment.findMany({
      orderBy: { createdAt: 'desc' },
      take,
      include: {
        tank: {
          select: { id: true, name: true, identifier: true, currentStockLiters: true }
        },
        fuelType: true,
        requestedBy: { select: { id: true, fullName: true, role: true } },
        approvedBy: { select: { id: true, fullName: true } }
      }
    });

    return sendSuccess(res, adjustments);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/stock/adjustments - Request an authorized stock adjustment
router.post(
  '/adjustments',
  validate(createAdjustmentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { tankId, adjustmentType, volumeLiters, reason } = req.body;

      const tank = await prisma.tank.findUnique({ where: { id: tankId } });
      if (!tank) throw new NotFoundError('Tank not found');

      const adjustment = await prisma.stockAdjustment.create({
        data: {
          tankId,
          fuelTypeId: tank.fuelTypeId,
          adjustmentType,
          volumeLiters,
          reason,
          status: 'PENDING_APPROVAL',
          requestedById: userId
        },
        include: {
          tank: true,
          fuelType: true,
          requestedBy: { select: { id: true, fullName: true } }
        }
      });

      return sendSuccess(res, adjustment, 'Stock adjustment requested for approval', 201);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/stock/adjustments/:id/approve - Approve adjustment and post to stock ledger
router.post(
  '/adjustments/:id/approve',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const adjustment = await prisma.stockAdjustment.findUnique({
        where: { id },
        include: { tank: true }
      });
      if (!adjustment) throw new NotFoundError('Stock adjustment not found');

      if (adjustment.status !== 'PENDING_APPROVAL') {
        throw new ValidationError(`Cannot approve adjustment with status '${adjustment.status}'`);
      }

      const volume = Number(adjustment.volumeLiters);
      const isGain = adjustment.adjustmentType === 'GAIN';

      const result = await prisma.$transaction(async (tx: any) => {
        // 1. Mark approved
        const approvedAdj = await tx.stockAdjustment.update({
          where: { id },
          data: {
            status: 'APPROVED',
            approvedById: managerId,
            approvedAt: new Date()
          }
        });

        // 2. Adjust physical tank stock
        const updatedTank = await tx.tank.update({
          where: { id: adjustment.tankId },
          data: {
            currentStockLiters: isGain
              ? { increment: volume }
              : { decrement: volume }
          }
        });

        // 3. Record in Stock Ledger
        await tx.stockLedger.create({
          data: {
            tankId: adjustment.tankId,
            fuelTypeId: adjustment.fuelTypeId,
            transactionType: isGain ? 'ADJUSTMENT_GAIN' : 'ADJUSTMENT_LOSS',
            referenceType: 'MANUAL_ADJUSTMENT',
            referenceId: adjustment.id,
            quantityIn: isGain ? volume : 0,
            quantityOut: isGain ? 0 : volume,
            balanceAfter: updatedTank.currentStockLiters,
            description: `Approved adjustment (${adjustment.adjustmentType}): ${adjustment.reason}`,
            recordedById: managerId
          }
        });

        return { approvedAdj, updatedTank };
      });

      return sendSuccess(res, result, 'Stock adjustment approved and applied to inventory');
    } catch (error) {
      next(error);
    }
  }
);

export default router;
export { router as stockRouter };
