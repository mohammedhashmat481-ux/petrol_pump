import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ConflictError } from '../../core/errors.js';
import { authMiddleware, invalidateAuthUserCache } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const createUserSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address').optional().nullable(),
    phone: z.string().min(10, 'Valid phone number required'),
    fullName: z.string().min(2, 'Full name is required'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    role: z.enum(['OWNER', 'MANAGER', 'WORKER']),
    designation: z.enum(['SUPERVISOR', 'CASHIER', 'ATTENDANT', 'OPERATOR', 'ACCOUNTANT']).optional()
  })
});

const updateUserSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email address').optional().nullable(),
    phone: z.string().min(10, 'Valid phone number required').optional(),
    fullName: z.string().min(2, 'Full name is required').optional(),
    role: z.enum(['OWNER', 'MANAGER', 'WORKER']).optional(),
    designation: z.enum(['SUPERVISOR', 'CASHIER', 'ATTENDANT', 'OPERATOR', 'ACCOUNTANT']).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional()
  })
});

const resetPasswordSchema = z.object({
  body: z.object({
    newPassword: z.string().min(6, 'Password must be at least 6 characters')
  })
});

// Protect all user routes with auth and manager/owner role
router.use(authMiddleware);

// GET /api/v1/users
router.get(
  '/',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { role, status, search } = req.query;

      const users = await prisma.user.findMany({
        where: {
          ...(role ? { role: role as any } : {}),
          ...(status ? { status: status as any } : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: String(search), mode: 'insensitive' } },
                  { email: { contains: String(search), mode: 'insensitive' } },
                  { phone: { contains: String(search) } }
                ]
              }
            : {})
        },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          designation: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          shiftAssignments: {
            include: {
              shift: {
                select: {
                  id: true,
                  name: true,
                  startTime: true,
                  endTime: true
                }
              }
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });

      return sendSuccess(res, users, 'Employees list retrieved');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/users
router.post(
  '/',
  requireRole('OWNER', 'MANAGER'),
  validate(createUserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, phone, fullName, password, role, designation } = req.body;

      // Check unique phone and email concurrently
      const [existingPhone, existingEmail] = await Promise.all([
        prisma.user.findUnique({ where: { phone }, select: { id: true } }),
        email ? prisma.user.findUnique({ where: { email }, select: { id: true } }) : Promise.resolve(null)
      ]);
      if (existingPhone) {
        throw new ConflictError('A user with this phone number already exists.');
      }
      if (existingEmail) {
        throw new ConflictError('A user with this email already exists.');
      }

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);

      const user = await prisma.user.create({
        data: {
          email: email || null,
          phone,
          fullName,
          passwordHash,
          role,
          designation: designation || 'ATTENDANT',
          status: 'ACTIVE'
        },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          designation: true,
          status: true,
          createdAt: true
        }
      });

      // Audit Log
      await prisma.auditLog.create({
        data: {
          entityName: 'User',
          entityId: user.id,
          action: 'CREATE',
          newData: user as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, user, 'Employee created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/users/:id
router.get(
  '/:id',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.params.id },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          designation: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          shiftAssignments: {
            include: {
              shift: true
            }
          }
        }
      });

      if (!user) {
        throw new NotFoundError('Employee not found');
      }

      return sendSuccess(res, user, 'Employee details retrieved');
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/users/:id
router.put(
  '/:id',
  requireRole('MANAGER', 'OWNER'),
  validate(updateUserSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { email, phone, fullName, role, designation, status } = req.body;

      const existing = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          designation: true,
          status: true
        }
      });
      if (!existing) {
        throw new NotFoundError('Employee not found');
      }

      // If user is editing an OWNER and is not an OWNER themselves
      if (existing.role === 'OWNER' && req.user!.role !== 'OWNER') {
        throw new ConflictError('Only the Owner can modify another Owner account');
      }

      const updated = await prisma.user.update({
        where: { id },
        data: {
          ...(email !== undefined ? { email: email || null } : {}),
          ...(phone ? { phone } : {}),
          ...(fullName ? { fullName } : {}),
          ...(role ? { role } : {}),
          ...(designation ? { designation } : {}),
          ...(status ? { status } : {})
        },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          designation: true,
          status: true,
          updatedAt: true
        }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'User',
          entityId: id,
          action: 'UPDATE',
          previousData: existing as any,
          newData: updated as any,
          userId: req.user!.id
        }
      });

      invalidateAuthUserCache(id);
      return sendSuccess(res, updated, 'Employee updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// PATCH /api/v1/users/:id/status
router.patch(
  '/:id/status',
  requireRole('MANAGER', 'OWNER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) {
        throw new NotFoundError('Employee not found');
      }

      const newStatus = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const updated = await prisma.user.update({
        where: { id },
        data: { status: newStatus },
        select: { id: true, fullName: true, status: true }
      });

      invalidateAuthUserCache(id);
      return sendSuccess(res, updated, `Employee status changed to ${newStatus}`);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/users/:id/reset-password
router.post(
  '/:id/reset-password',
  requireRole('MANAGER', 'OWNER'),
  validate(resetPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { newPassword } = req.body;

      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) {
        throw new NotFoundError('Employee not found');
      }

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(newPassword, salt);

      await prisma.user.update({
        where: { id },
        data: { passwordHash }
      });

      await prisma.auditLog.create({
        data: {
          entityName: 'User',
          entityId: id,
          action: 'PASSWORD_RESET',
          userId: req.user!.id
        }
      });

      invalidateAuthUserCache(id);
      return sendSuccess(res, null, 'Employee password reset successfully');
    } catch (error) {
      next(error);
    }
  }
);

export const usersRouter = router;
