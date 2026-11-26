import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError, ValidationError, ConflictError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();
router.use(authMiddleware);

const createCustomerSchema = z.object({
  body: z.object({
    companyName: z.string().min(2, 'Company/Customer name is required'),
    contactPerson: z.string().min(2, 'Contact person is required'),
    phone: z.string().min(10, 'Valid 10-digit phone number is required'),
    gstin: z.string().optional().nullable(),
    creditLimit: z.number().nonnegative('Credit limit must be positive').default(50000)
  })
});

const createVehicleSchema = z.object({
  body: z.object({
    vehicleNumber: z.string().min(4, 'Valid vehicle registration number is required'),
    driverName: z.string().optional().nullable(),
    dailyLimitLiters: z.number().positive().optional().nullable()
  })
});

const creditSaleSchema = z.object({
  body: z.object({
    shiftSessionId: z.string().uuid(),
    customerId: z.string().uuid(),
    vehicleId: z.string().uuid().optional().nullable(),
    nozzleId: z.string().uuid(),
    liters: z.number().positive('Fuel liters must be positive'),
    billNumber: z.string().min(1, 'Bill/Indent slip number is required')
  })
});

const customerPaymentSchema = z.object({
  body: z.object({
    customerId: z.string().uuid(),
    amountPaid: z.number().positive('Amount paid must be greater than zero'),
    paymentMode: z.enum(['CASH', 'UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'FLEET_CARD', 'CREDIT_UDHAAR', 'OTHER']),
    referenceNumber: z.string().optional().nullable(),
    notes: z.string().optional().nullable()
  })
});

// GET /api/v1/credit/customers
router.get('/customers', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const customers = await prisma.creditCustomer.findMany({
      include: {
        vehicles: { where: { isActive: true } },
        _count: { select: { creditSales: true, payments: true } }
      },
      orderBy: { companyName: 'asc' }
    });

    return sendSuccess(res, customers, 'Credit customers retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/credit/customers
router.post(
  '/customers',
  requireRole('OWNER', 'MANAGER'),
  validate(createCustomerSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { companyName, contactPerson, phone, gstin, creditLimit } = req.body;

      const existing = await prisma.creditCustomer.findUnique({ where: { phone } });
      if (existing) {
        throw new ConflictError('A credit customer with this phone number already exists.');
      }

      const customer = await prisma.creditCustomer.create({
        data: {
          companyName,
          contactPerson,
          phone,
          gstin: gstin || null,
          creditLimit,
          currentBalance: 0
        }
      });

      return sendSuccess(res, customer, 'Credit customer account created successfully', 201);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/credit/customers/:id/vehicles
router.post(
  '/customers/:id/vehicles',
  validate(createVehicleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { vehicleNumber, driverName, dailyLimitLiters } = req.body;

      const customer = await prisma.creditCustomer.findUnique({ where: { id } });
      if (!customer) throw new NotFoundError('Customer not found');

      const vehicle = await prisma.creditVehicle.create({
        data: {
          customerId: id,
          vehicleNumber: vehicleNumber.toUpperCase().trim(),
          driverName: driverName || null,
          dailyLimitLiters: dailyLimitLiters || null
        }
      });

      return sendSuccess(res, vehicle, 'Vehicle registered to credit customer', 201);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/credit/customers/:id/ledger - Customer statement & payment history
router.get('/customers/:id/ledger', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const customer = await prisma.creditCustomer.findUnique({
      where: { id },
      include: {
        vehicles: true,
        ledgerEntries: {
          orderBy: { createdAt: 'desc' },
          take: 100
        },
        creditSales: {
          include: {
            vehicle: true,
            fuelType: true,
            worker: { select: { fullName: true } }
          },
          orderBy: { createdAt: 'desc' },
          take: 50
        },
        payments: {
          include: { recordedBy: { select: { fullName: true } } },
          orderBy: { paymentDate: 'desc' },
          take: 50
        }
      }
    });

    if (!customer) throw new NotFoundError('Customer not found');

    return sendSuccess(res, customer, 'Customer credit ledger statement retrieved');
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/credit/sales - Record B2B Fuel Indent Dispensing
router.post(
  '/sales',
  validate(creditSaleSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.user!.id;
      const { shiftSessionId, customerId, vehicleId, nozzleId, liters, billNumber } = req.body;

      const [customer, nozzle, session] = await Promise.all([
        prisma.creditCustomer.findUnique({ where: { id: customerId } }),
        prisma.nozzle.findUnique({
          where: { id: nozzleId },
          include: { fuelType: true }
        }),
        prisma.shiftSession.findUnique({ where: { id: shiftSessionId } })
      ]);

      if (!customer) throw new NotFoundError('Credit customer account not found');
      if (!customer.isActive) throw new ValidationError('Credit customer account is suspended');
      if (!nozzle) throw new NotFoundError('Nozzle not found');
      if (!session || session.status === 'CLOSED') {
        throw new ValidationError('Cannot record credit sales to an inactive or closed shift');
      }

      const rate = Number(nozzle.fuelType.currentPrice);
      const totalAmount = Math.round(liters * rate * 100) / 100;

      // Credit limit check
      const newBalance = Number(customer.currentBalance) + totalAmount;
      if (newBalance > Number(customer.creditLimit)) {
        throw new ValidationError(
          `Credit limit exceeded. Current: ₹${Number(customer.currentBalance).toFixed(2)}, Limit: ₹${Number(customer.creditLimit).toFixed(2)}, Sale: ₹${totalAmount.toFixed(2)}`
        );
      }

      // Execute atomic transaction: Record sale, update customer balance, append ledger entry
      const result = await prisma.$transaction(async (tx) => {
        const sale = await tx.creditSaleTransaction.create({
          data: {
            shiftSessionId,
            customerId,
            vehicleId: vehicleId || null,
            nozzleId,
            fuelTypeId: nozzle.fuelTypeId,
            liters,
            ratePerLiter: rate,
            totalAmount,
            billNumber,
            workerId
          },
          include: {
            customer: true,
            vehicle: true,
            fuelType: true
          }
        });

        // Increment customer balance
        await tx.creditCustomer.update({
          where: { id: customerId },
          data: { currentBalance: newBalance }
        });

        // Append to ledger
        await tx.customerLedgerEntry.create({
          data: {
            customerId,
            entryType: 'CREDIT_SALE',
            amount: totalAmount,
            runningBalance: newBalance,
            referenceNumber: billNumber,
            notes: `Dispensed ${liters.toFixed(3)}L ${nozzle.fuelType.name} via ${nozzle.nozzleNumber}`
          }
        });

        return sale;
      });

      return sendSuccess(res, result, 'Credit fuel sale recorded and customer ledger updated', 201);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/credit/payments - Customer payment received (Credit Recovery)
router.post(
  '/payments',
  requireRole('OWNER', 'MANAGER'),
  validate(customerPaymentSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workerId = req.user!.id;
      const { customerId, amountPaid, paymentMode, referenceNumber, notes } = req.body;

      const customer = await prisma.creditCustomer.findUnique({ where: { id: customerId } });
      if (!customer) throw new NotFoundError('Customer not found');

      const newBalance = Math.max(0, Number(customer.currentBalance) - amountPaid);

      const result = await prisma.$transaction(async (tx) => {
        const payment = await tx.creditPayment.create({
          data: {
            customerId,
            amountPaid,
            paymentMode,
            referenceNumber: referenceNumber || null,
            notes: notes || null,
            recordedById: workerId
          }
        });

        await tx.creditCustomer.update({
          where: { id: customerId },
          data: { currentBalance: newBalance }
        });

        await tx.customerLedgerEntry.create({
          data: {
            customerId,
            entryType: 'PAYMENT_RECEIVED',
            amount: amountPaid,
            runningBalance: newBalance,
            referenceNumber: referenceNumber || null,
            notes: notes || `Payment received via ${paymentMode}`
          }
        });

        return payment;
      });

      return sendSuccess(res, result, 'Customer payment logged and ledger balance updated', 201);
    } catch (error) {
      next(error);
    }
  }
);

export const creditRouter = router;
