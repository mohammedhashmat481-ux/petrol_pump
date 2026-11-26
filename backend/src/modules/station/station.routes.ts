import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { NotFoundError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const updateStationSchema = z.object({
  body: z.object({
    pumpName: z.string().min(2, 'Pump name is required'),
    companyName: z.string().min(2, 'Oil marketing company is required'),
    dealerCode: z.string().min(2, 'Dealer code is required'),
    gstin: z.string().min(15, 'Valid 15-character GSTIN required'),
    vatTinNumber: z.string().optional().nullable(),
    addressLine: z.string().min(3, 'Address is required'),
    city: z.string().min(2, 'City is required'),
    state: z.string().min(2, 'State is required'),
    pincode: z.string().min(6, 'Valid 6-digit Pincode required'),
    phone: z.string().min(10, 'Valid phone number required'),
    email: z.string().email('Valid email required').optional().nullable(),
    currency: z.string().default('INR'),
    timezone: z.string().default('Asia/Kolkata')
  })
});

router.use(authMiddleware);

// GET /api/v1/station/profile
router.get(
  '/profile',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const station = await prisma.stationProfile.findFirst();
      if (!station) {
        throw new NotFoundError('Station profile not configured yet');
      }
      return sendSuccess(res, station, 'Station profile retrieved');
    } catch (error) {
      next(error);
    }
  }
);

// PUT /api/v1/station/profile
router.put(
  '/profile',
  requireRole('OWNER'),
  validate(updateStationSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = req.body;
      const existing = await prisma.stationProfile.findFirst();

      let updated;
      if (existing) {
        updated = await prisma.stationProfile.update({
          where: { id: existing.id },
          data
        });
      } else {
        updated = await prisma.stationProfile.create({
          data
        });
      }

      await prisma.auditLog.create({
        data: {
          entityName: 'StationProfile',
          entityId: updated.id,
          action: 'UPDATE',
          previousData: existing as any,
          newData: updated as any,
          userId: req.user!.id
        }
      });

      return sendSuccess(res, updated, 'Station profile updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

export const stationRouter = router;
