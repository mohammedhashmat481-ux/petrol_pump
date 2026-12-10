import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../../core/prisma.js';
import { sendSuccess } from '../../core/response.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

// GET /api/v1/dashboard/stats - Real-time statistics from actual database
router.get('/stats', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [
      station,
      dispensers,
      tanks,
      fuelTypes,
      users,
      shifts,
      recentPriceChanges
    ] = await Promise.all([
      prisma.stationProfile.findFirst(),
      prisma.dispenserUnit.findMany({
        orderBy: { machineNumber: 'asc' },
        include: {
          nozzles: {
            orderBy: { nozzleNumber: 'asc' },
            include: {
              fuelType: {
                select: { id: true, code: true, name: true, currentPrice: true, colorHex: true, status: true }
              },
              tank: {
                select: { id: true, identifier: true, name: true, fuelTypeId: true, status: true }
              }
            }
          }
        }
      }),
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
          fuelType: {
            select: { id: true, code: true, name: true, currentPrice: true, colorHex: true, status: true }
          }
        }
      }),
      prisma.fuelType.findMany({
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, currentPrice: true, colorHex: true, status: true }
      }),
      prisma.user.findMany({
        select: { id: true, role: true, status: true }
      }),
      prisma.shiftMaster.findMany({
        orderBy: { startTime: 'asc' },
        include: {
          assignedEmployees: {
            include: {
              employee: {
                select: { id: true, fullName: true, role: true, designation: true, status: true }
              }
            }
          }
        }
      }),
      prisma.fuelPriceHistory.findMany({
        take: 5,
        orderBy: { effectiveTime: 'desc' },
        include: {
          fuelType: { select: { code: true, name: true, colorHex: true } },
          updatedBy: { select: { fullName: true } }
        }
      })
    ]);

    // Derive flat nozzles list from dispensers to avoid querying nozzles and tanks twice
    const nozzles = dispensers.flatMap((d) =>
      d.nozzles.map((n) => ({
        ...n,
        dispenser: {
          id: d.id,
          machineNumber: d.machineNumber,
          makeModel: d.makeModel,
          status: d.status
        }
      }))
    );

    const activeDispensers = dispensers.filter((d) => d.status === 'ACTIVE').length;
    const activeNozzles = nozzles.filter((n) => n.status === 'ACTIVE').length;

    // Tank metrics
    const totalCapacityLiters = tanks.reduce((acc, t) => acc + Number(t.capacityLiters), 0);
    const totalCurrentStockLiters = tanks.reduce((acc, t) => acc + Number(t.currentStockLiters), 0);
    const lowStockTanks = tanks.filter(
      (t) => Number(t.currentStockLiters) <= Number(t.minimumStockLiters)
    );

    // Employee metrics
    const activeStaff = users.filter((u) => u.status === 'ACTIVE').length;
    const ownersCount = users.filter((u) => u.role === 'OWNER').length;
    const managersCount = users.filter((u) => u.role === 'MANAGER').length;
    const workersCount = users.filter((u) => u.role === 'WORKER').length;

    // Current active shift estimation based on IST hours
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const currentTimeStr = formatter.format(now);
    const [curH, curM] = currentTimeStr.split(':').map(Number);
    const curMinutes = curH * 60 + curM;

    let currentActiveShift = null;
    for (const shift of shifts) {
      if (shift.status !== 'ACTIVE') continue;
      const [sh, sm] = shift.startTime.split(':').map(Number);
      const [eh, em] = shift.endTime.split(':').map(Number);
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;

      if (!shift.isOvernight) {
        if (curMinutes >= startMin && curMinutes < endMin) {
          currentActiveShift = shift;
          break;
        }
      } else {
        if (curMinutes >= startMin || curMinutes < endMin) {
          currentActiveShift = shift;
          break;
        }
      }
    }

    const payload = {
      station: station || {
        pumpName: 'Petrol Pump Management System',
        companyName: 'Not Configured',
        dealerCode: 'N/A',
        currency: 'INR'
      },
      machines: {
        total: dispensers.length,
        active: activeDispensers,
        list: dispensers
      },
      nozzles: {
        total: nozzles.length,
        active: activeNozzles,
        list: nozzles
      },
      tanks: {
        total: tanks.length,
        totalCapacityLiters,
        totalCurrentStockLiters,
        overallFillPercentage: totalCapacityLiters > 0 ? (totalCurrentStockLiters / totalCapacityLiters) * 100 : 0,
        lowStockAlertCount: lowStockTanks.length,
        items: tanks.map((t) => ({
          ...t,
          fillPercentage: Number(t.capacityLiters) > 0 ? (Number(t.currentStockLiters) / Number(t.capacityLiters)) * 100 : 0,
          isLowStock: Number(t.currentStockLiters) <= Number(t.minimumStockLiters)
        }))
      },
      fuels: fuelTypes.map((f) => ({
        id: f.id,
        code: f.code,
        name: f.name,
        price: Number(f.currentPrice),
        colorHex: f.colorHex,
        status: f.status
      })),
      staff: {
        total: users.length,
        active: activeStaff,
        owners: ownersCount,
        managers: managersCount,
        workers: workersCount
      },
      shifts: {
        total: shifts.length,
        active: shifts.filter((s) => s.status === 'ACTIVE').length,
        currentActiveShift,
        currentTimeIST: currentTimeStr
      },
      recentPriceChanges
    };

    return sendSuccess(res, payload, 'Dashboard statistics retrieved');
  } catch (error) {
    next(error);
  }
});

export const dashboardRouter = router;
