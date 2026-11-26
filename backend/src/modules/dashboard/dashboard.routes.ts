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
      nozzles,
      tanks,
      fuelTypes,
      users,
      shifts,
      recentPriceChanges
    ] = await Promise.all([
      prisma.stationProfile.findFirst(),
      prisma.dispenserUnit.findMany({
        include: {
          nozzles: {
            include: { fuelType: true, tank: true }
          }
        }
      }),
      prisma.nozzle.findMany({
        include: {
          dispenser: true,
          fuelType: true,
          tank: true
        }
      }),
      prisma.tank.findMany({
        include: { fuelType: true }
      }),
      prisma.fuelType.findMany({
        orderBy: { code: 'asc' }
      }),
      prisma.user.findMany({
        select: { id: true, fullName: true, role: true, designation: true, status: true }
      }),
      prisma.shiftMaster.findMany({
        include: {
          assignedEmployees: {
            include: { employee: true }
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

    // Compute live analytics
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
    const currentTimeStr = formatter.format(now); // e.g. "12:45"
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
        // Overnight, e.g. 22:00 to 06:00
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
