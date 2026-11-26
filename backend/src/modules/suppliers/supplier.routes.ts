import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();
router.use(authMiddleware);

const createSupplierSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Supplier name is required'),
    supplierCode: z.string().min(2, 'Supplier code is required'),
    contactPerson: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    gstin: z.string().optional().nullable(),
    address: z.string().optional().nullable()
  })
});

const updateSupplierSchema = z.object({
  body: z.object({
    name: z.string().min(2).optional(),
    supplierCode: z.string().min(2).optional(),
    contactPerson: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    email: z.string().email().optional().nullable().or(z.literal('')),
    gstin: z.string().optional().nullable(),
    address: z.string().optional().nullable()
  })
});

// GET /api/v1/suppliers - List all suppliers
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const suppliers = await prisma.supplier.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { purchases: true }
        }
      }
    });

    return sendSuccess(res, suppliers);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/suppliers/:id - Get supplier by ID with purchase history
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: {
        purchases: {
          orderBy: { purchaseDate: 'desc' },
          take: 10,
          include: {
            items: {
              include: {
                fuelType: true,
                tank: true
              }
            }
          }
        },
        _count: {
          select: { purchases: true }
        }
      }
    });

    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    return sendSuccess(res, supplier);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/suppliers - Create supplier
router.post(
  '/',
  requireRole('MANAGER', 'OWNER'),
  validate(createSupplierSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, supplierCode, contactPerson, phone, email, gstin, address } = req.body;

      const existing = await prisma.supplier.findUnique({
        where: { supplierCode }
      });

      if (existing) {
        throw new ConflictError(`Supplier code '${supplierCode}' already exists`);
      }

      const supplier = await prisma.supplier.create({
        data: {
          name,
          supplierCode,
          contactPerson,
          phone,
          email: email || null,
          gstin,
          address,
          status: 'ACTIVE'
        }
      });

      return sendSuccess(res, supplier, 'Supplier created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/suppliers/:id - Update supplier
router.put(
  '/:id',
  requireRole('MANAGER', 'OWNER'),
  validate(updateSupplierSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const data = req.body;

      const supplier = await prisma.supplier.findUnique({ where: { id } });
      if (!supplier) {
        throw new NotFoundError('Supplier not found');
      }

      if (data.supplierCode && data.supplierCode !== supplier.supplierCode) {
        const duplicate = await prisma.supplier.findUnique({
          where: { supplierCode: data.supplierCode }
        });
        if (duplicate) {
          throw new ConflictError(`Supplier code '${data.supplierCode}' already in use`);
        }
      }

      const updated = await prisma.supplier.update({
        where: { id },
        data: {
          ...data,
          email: data.email || null
        }
      });

      return sendSuccess(res, updated, 'Supplier updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /api/v1/suppliers/:id - Deactivate supplier
router.delete(
  '/:id',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      const supplier = await prisma.supplier.findUnique({ where: { id } });
      if (!supplier) {
        throw new NotFoundError('Supplier not found');
      }

      const updated = await prisma.supplier.update({
        where: { id },
        data: { status: 'INACTIVE' }
      });

      return sendSuccess(res, updated, 'Supplier deactivated successfully');
    } catch (error) {
      next(error);
    }
  }
);

export default router;
export { router as supplierRouter };
