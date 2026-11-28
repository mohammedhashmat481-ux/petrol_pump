import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { parsePagination } from '../../core/pagination.js';

const router = Router();
router.use(authMiddleware);

const createExpenseSchema = z.object({
  body: z.object({
    shiftSessionId: z.string().uuid().optional().nullable(),
    category: z.enum([
      'EMPLOYEE_EXPENSE',
      'OFFICE_EXPENSE',
      'GENERATOR_DIESEL',
      'TEA_SNACKS',
      'STATIONERY',
      'MAINTENANCE',
      'OTHER'
    ]),
    amount: z.number().positive('Expense amount must be greater than zero'),
    description: z.string().min(2, 'Description is required'),
    remarks: z.string().optional().nullable(),
    receiptUrl: z.string().optional().nullable()
  })
});

const approveExpenseSchema = z.object({
  body: z.object({
    status: z.enum(['APPROVED', 'REJECTED']).optional().default('APPROVED')
  }).optional().default({ status: 'APPROVED' })
});

// GET /api/v1/expenses
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { shiftSessionId, category, status } = req.query;
    const { skip, take, startDate, endDate } = parsePagination(req, 50, 200);

    const expenses = await prisma.expense.findMany({
      where: {
        ...(shiftSessionId ? { shiftSessionId: String(shiftSessionId) } : {}),
        ...(category ? { category: category as any } : {}),
        ...(status ? { status: status as any } : {}),
        ...(startDate || endDate
          ? {
              createdAt: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {})
              }
            }
          : {})
      },
      include: {
        recordedBy: { select: { id: true, fullName: true, role: true } },
        approvedBy: { select: { id: true, fullName: true } }
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take
    });

    return sendSuccess(res, expenses, 'Expenses retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/expenses
router.post(
  '/',
  validate(createExpenseSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.user!.id;
      const { shiftSessionId, category, amount, description, remarks, receiptUrl } = req.body;

      // Workers can submit; if Manager/Owner submits, auto-approve
      const initialStatus = req.user!.role === 'WORKER' ? 'PENDING_APPROVAL' : 'APPROVED';

      const expense = await prisma.expense.create({
        data: {
          shiftSessionId: shiftSessionId || null,
          category,
          amount,
          description,
          remarks: remarks || null,
          receiptUrl: receiptUrl || null,
          status: initialStatus,
          recordedById: workerId,
          approvedById: initialStatus === 'APPROVED' ? workerId : null,
          approvedAt: initialStatus === 'APPROVED' ? new Date() : null
        },
        include: {
          recordedBy: { select: { fullName: true } }
        }
      });

      return sendSuccess(res, expense, 'Expense recorded successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// PATCH & POST /api/v1/expenses/:id/approve - Manager approve or reject
const handleApproveExpense = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const managerId = req.user!.id;
    const status = req.body?.status || 'APPROVED';

    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Expense not found');

    const updated = await prisma.expense.update({
      where: { id },
      data: {
        status,
        approvedById: managerId,
        approvedAt: new Date()
      }
    });

    return sendSuccess(res, updated, `Expense status updated to ${status}`);
  } catch (error) {
    next(error);
  }
};

router.patch(
  '/:id/approve',
  requireRole('MANAGER', 'OWNER'),
  validate(approveExpenseSchema),
  handleApproveExpense
);

router.post(
  '/:id/approve',
  requireRole('MANAGER', 'OWNER'),
  validate(approveExpenseSchema),
  handleApproveExpense
);

export const expensesRouter = router;
