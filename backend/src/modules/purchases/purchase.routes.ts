import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ValidationError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { parsePagination } from '../../core/pagination.js';

const router = Router();
router.use(authMiddleware);

const purchaseItemSchema = z.object({
  fuelTypeId: z.string().uuid('Valid fuelTypeId is required'),
  tankId: z.string().uuid('Valid tankId is required'),
  invoiceQuantity: z.number().positive('Invoice quantity must be greater than zero'),
  actualReceivedQuantity: z.number().min(0, 'Received quantity cannot be negative'),
  purchaseRate: z.number().positive('Purchase rate must be positive'),
  densityObserved: z.number().optional().nullable(),
  temperatureObserved: z.number().optional().nullable(),
  chamberNumber: z.string().optional().nullable(),
  tankDipBeforeMm: z.number().optional().nullable(),
  tankDipAfterMm: z.number().optional().nullable(),
  remarks: z.string().optional().nullable()
});

const createPurchaseSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid('Valid supplierId is required'),
    purchaseDate: z.string().min(10, 'Valid date (YYYY-MM-DD) is required'),
    indentNumber: z.string().min(2, 'Indent number is required'),
    invoiceNumber: z.string().min(2, 'Invoice number is required'),
    tankerNumber: z.string().min(2, 'Tanker registration number is required'),
    driverName: z.string().optional().nullable(),
    driverPhone: z.string().optional().nullable(),
    deliveryTime: z.string().optional().nullable(),
    remarks: z.string().optional().nullable(),
    invoiceDocumentUrl: z.string().optional().nullable(),
    status: z.enum(['DRAFT', 'SUBMITTED']).default('SUBMITTED'),
    items: z.array(purchaseItemSchema).min(1, 'At least one fuel item is required')
  })
});

const rejectPurchaseSchema = z.object({
  body: z.object({
    rejectionReason: z.string().min(3, 'Rejection reason is required')
  })
});

// GET /api/v1/purchases - List purchase orders
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, supplierId, fromDate, toDate } = req.query;

    const where: any = {};
    if (status) where.status = status as string;
    if (supplierId) where.supplierId = supplierId as string;
    if (fromDate || toDate) {
      where.purchaseDate = {};
      if (fromDate) where.purchaseDate.gte = new Date(fromDate as string);
      if (toDate) where.purchaseDate.lte = new Date(toDate as string);
    }

    const { skip, take } = parsePagination(req, 50, 200);

    const purchases = await prisma.purchaseOrder.findMany({
      where,
      orderBy: { purchaseDate: 'desc' },
      skip,
      take,
      include: {
        supplier: true,
        createdBy: { select: { id: true, fullName: true, role: true } },
        verifiedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            fuelType: true,
            tank: {
              select: { id: true, identifier: true, name: true, currentStockLiters: true, capacityLiters: true }
            }
          }
        }
      }
    });

    return sendSuccess(res, purchases);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/purchases/:id - Get single purchase order
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const purchase = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        createdBy: { select: { id: true, fullName: true, role: true } },
        verifiedBy: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        rejectedBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            fuelType: true,
            tank: {
              select: { id: true, identifier: true, name: true, currentStockLiters: true, capacityLiters: true }
            }
          }
        },
        stockLedgerEntries: {
          take: 50,
          orderBy: { transactionDate: 'desc' }
        }
      }
    });

    if (!purchase) {
      throw new NotFoundError('Purchase order not found');
    }

    return sendSuccess(res, purchase);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/purchases - Create purchase entry
router.post(
  '/',
  validate(createPurchaseSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const {
        supplierId,
        purchaseDate,
        indentNumber,
        invoiceNumber,
        tankerNumber,
        driverName,
        driverPhone,
        deliveryTime,
        remarks,
        invoiceDocumentUrl,
        status,
        items
      } = req.body;

      // Verify supplier
      const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) throw new NotFoundError('Supplier not found');

      // Calculate totals
      let totalInvoiceAmount = 0;
      let totalInvoiceQuantity = 0;
      let totalReceivedQuantity = 0;
      let totalShortageQuantity = 0;

      const processedItems = items.map((item: any) => {
        const invQty = Number(item.invoiceQuantity);
        const recQty = Number(item.actualReceivedQuantity);
        const rate = Number(item.purchaseRate);
        const shortage = Math.max(0, invQty - recQty);
        const itemTotal = Math.round(invQty * rate * 100) / 100;

        totalInvoiceAmount += itemTotal;
        totalInvoiceQuantity += invQty;
        totalReceivedQuantity += recQty;
        totalShortageQuantity += shortage;

        return {
          fuelTypeId: item.fuelTypeId,
          tankId: item.tankId,
          invoiceQuantity: invQty,
          actualReceivedQuantity: recQty,
          shortageQuantity: shortage,
          purchaseRate: rate,
          totalAmount: itemTotal,
          densityObserved: item.densityObserved || null,
          temperatureObserved: item.temperatureObserved || null,
          chamberNumber: item.chamberNumber || null,
          tankDipBeforeMm: item.tankDipBeforeMm || null,
          tankDipAfterMm: item.tankDipAfterMm || null,
          remarks: item.remarks || null
        };
      });

      const purchase = await prisma.purchaseOrder.create({
        data: {
          supplierId,
          purchaseDate: new Date(purchaseDate),
          indentNumber,
          invoiceNumber,
          tankerNumber,
          driverName: driverName || null,
          driverPhone: driverPhone || null,
          deliveryTime: deliveryTime ? new Date(deliveryTime) : null,
          remarks: remarks || null,
          invoiceDocumentUrl: invoiceDocumentUrl || null,
          status: status || 'SUBMITTED',
          totalInvoiceAmount,
          totalInvoiceQuantity,
          totalReceivedQuantity,
          totalShortageQuantity,
          isStockUpdated: false,
          createdById: userId,
          items: {
            create: processedItems
          }
        },
        include: {
          supplier: true,
          items: {
            include: {
              fuelType: true,
              tank: true
            }
          }
        }
      });

      return sendSuccess(res, purchase, 'Purchase order recorded successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/purchases/:id/submit - Submit draft purchase
router.post('/:id/submit', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const purchase = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!purchase) throw new NotFoundError('Purchase order not found');

    if (purchase.status !== 'DRAFT' && purchase.status !== 'REJECTED') {
      throw new ValidationError(`Cannot submit purchase in '${purchase.status}' status`);
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'SUBMITTED', rejectionReason: null }
    });

    return sendSuccess(res, updated, 'Purchase submitted for verification');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/purchases/:id/verify - Manager verifies decantation
router.post(
  '/:id/verify',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const purchase = await prisma.purchaseOrder.findUnique({ where: { id } });
      if (!purchase) throw new NotFoundError('Purchase order not found');

      if (purchase.status !== 'SUBMITTED') {
        throw new ValidationError(`Only SUBMITTED purchases can be verified. Current status: ${purchase.status}`);
      }

      const updated = await prisma.purchaseOrder.update({
        where: { id },
        data: {
          status: 'VERIFIED',
          verifiedById: managerId
        }
      });

      return sendSuccess(res, updated, 'Purchase decantation verified successfully');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/purchases/:id/approve - Approve purchase and commit to stock ledger (IDEMPOTENT)
router.post(
  '/:id/approve',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;

      const purchase = await prisma.purchaseOrder.findUnique({
        where: { id },
        include: { items: true, supplier: true }
      });

      if (!purchase) throw new NotFoundError('Purchase order not found');

      if (purchase.status === 'APPROVED' || purchase.isStockUpdated) {
        throw new ConflictError('Purchase order has already been approved and stock is already updated.');
      }

      if (purchase.status !== 'VERIFIED' && purchase.status !== 'SUBMITTED') {
        throw new ValidationError(`Cannot approve purchase in '${purchase.status}' status`);
      }

      const now = new Date();

      // Transaction: Update purchase status, increment tank current stock, create StockLedger entries
      const result = await prisma.$transaction(async (tx: any) => {
        // 1. Mark Purchase as APPROVED and stock updated
        const approvedPurchase = await tx.purchaseOrder.update({
          where: { id },
          data: {
            status: 'APPROVED',
            isStockUpdated: true,
            stockUpdatedAt: now,
            approvedById: managerId
          }
        });

        // 2. Process each item: update tank stock & record in stock ledger
        for (const item of purchase.items) {
          const receivedLiters = Number(item.actualReceivedQuantity);

          if (receivedLiters > 0) {
            // Increment physical tank stock
            const updatedTank = await tx.tank.update({
              where: { id: item.tankId },
              data: {
                currentStockLiters: {
                  increment: receivedLiters
                }
              }
            });

            // Log into Stock Ledger (single source of truth)
            await tx.stockLedger.create({
              data: {
                tankId: item.tankId,
                fuelTypeId: item.fuelTypeId,
                transactionType: 'PURCHASE_RECEIPT',
                referenceType: 'PURCHASE_ORDER',
                referenceId: purchase.id,
                purchaseOrderId: purchase.id,
                quantityIn: receivedLiters,
                quantityOut: 0.000,
                balanceAfter: updatedTank.currentStockLiters,
                unitPrice: item.purchaseRate,
                description: `Fuel decantation from tanker ${purchase.tankerNumber} under invoice ${purchase.invoiceNumber} (${purchase.supplier.name})`,
                recordedById: managerId,
                transactionDate: now
              }
            });
          }
        }

        // 3. Audit log
        await tx.auditLog.create({
          data: {
            entityName: 'PurchaseOrder',
            entityId: id,
            action: 'PURCHASE_APPROVED',
            newData: {
              invoiceNumber: purchase.invoiceNumber,
              totalReceivedQuantity: purchase.totalReceivedQuantity,
              approvedBy: managerId
            },
            userId: managerId
          }
        });

        return approvedPurchase;
      });

      return sendSuccess(res, result, 'Purchase approved successfully. Tanks and stock ledger updated.');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/purchases/:id/reject - Reject purchase back with remarks
router.post(
  '/:id/reject',
  requireRole('MANAGER', 'OWNER'),
  validate(rejectPurchaseSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const managerId = req.user!.id;
      const { rejectionReason } = req.body;

      const purchase = await prisma.purchaseOrder.findUnique({ where: { id } });
      if (!purchase) throw new NotFoundError('Purchase order not found');

      if (purchase.status === 'APPROVED' || purchase.isStockUpdated) {
        throw new ConflictError('Cannot reject an already approved purchase where stock has been credited.');
      }

      const updated = await prisma.purchaseOrder.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectionReason,
          rejectedById: managerId
        }
      });

      return sendSuccess(res, updated, 'Purchase decantation rejected with remarks');
    } catch (error) {
      next(error);
    }
  }
);

export default router;
export { router as purchaseRouter };
