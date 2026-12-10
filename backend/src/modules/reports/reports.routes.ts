import { Router, Request, Response, NextFunction } from 'express';
import { sendSuccess } from '../../core/response.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import {
  getDateRange,
  getDailySalesReport,
  getFinancialReport,
  getEmployeeReport,
  getStockReport,
  getMachineReport,
  getNozzleReport,
  getFuelReport,
  getSupplierReport,
  getCustomerCreditReport,
  getExpenseReport,
  getAttendanceReport,
  getAuditHistory,
  generateCsv
} from './reports.service.js';

const router = Router();
router.use(authMiddleware);

// GET /api/v1/reports/daily-sales
router.get('/daily-sales', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate, machineId, fuelTypeId, employeeId } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const report = await getDailySalesReport(dateRange, {
      machineId: machineId as string,
      fuelTypeId: fuelTypeId as string,
      employeeId: employeeId as string
    });

    return sendSuccess(res, report);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/financial
router.get('/financial', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const report = await getFinancialReport(dateRange);
    return sendSuccess(res, report);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/employees
router.get('/employees', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const report = await getEmployeeReport(dateRange);
    return sendSuccess(res, report);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/stock
router.get('/stock', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const report = await getStockReport(dateRange);
    return sendSuccess(res, report);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/machines
router.get('/machines', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getMachineReport(dateRange);
    return sendSuccess(res, { dateRange, machines: data });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/nozzles
router.get('/nozzles', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getNozzleReport(dateRange);
    return sendSuccess(res, { dateRange, nozzles: data });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/fuels
router.get('/fuels', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getFuelReport(dateRange);
    return sendSuccess(res, { dateRange, fuels: data });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/suppliers
router.get('/suppliers', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getSupplierReport(dateRange);
    return sendSuccess(res, { dateRange, suppliers: data });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/customer-credit (and /credit alias)
const customerCreditHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getCustomerCreditReport(dateRange);
    return sendSuccess(res, { dateRange, customers: data });
  } catch (error) {
    next(error);
  }
};
router.get('/customer-credit', requireRole('MANAGER', 'OWNER'), customerCreditHandler);
router.get('/credit', requireRole('MANAGER', 'OWNER'), customerCreditHandler);

// GET /api/v1/reports/expenses
router.get('/expenses', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getExpenseReport(dateRange);
    return sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/attendance
router.get('/attendance', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);

    const data = await getAttendanceReport(dateRange);
    return sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/history - Searchable Audit Trail
router.get('/history', requireRole('MANAGER', 'OWNER'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { search, entityName, action, userId, startDate, endDate, page, limit } = req.query;

    const data = await getAuditHistory({
      search: search as string,
      entityName: entityName as string,
      action: action as string,
      userId: userId as string,
      startDate: startDate as string,
      endDate: endDate as string,
      page: page ? parseInt(page as string, 10) : 1,
      limit: limit ? parseInt(limit as string, 10) : 50
    });

    return sendSuccess(res, data);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/reports/export - Direct CSV/Excel download
router.get('/export', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { type, period, startDate, endDate } = req.query;
    const dateRange = getDateRange(period as string, startDate as string, endDate as string);
    const reportType = (type as string) || 'daily-sales';

    let headers: string[] = [];
    let rows: (string | number | null | undefined)[][] = [];
    const filename = `${reportType}-report-${new Date().toISOString().split('T')[0]}.csv`;

    if (reportType === 'daily-sales') {
      const data = await getDailySalesReport(dateRange);
      headers = [
        'Date',
        'Shift',
        'Employee',
        'Machine',
        'Nozzle',
        'Fuel Type',
        'Opening Meter',
        'Closing Meter',
        'Meter Diff',
        'Testing (L)',
        'Net Litres Sold',
        'Fuel Rate (INR)',
        'Sales Amount (INR)'
      ];
      rows = data.records.map((r) => [
        new Date(r.date).toLocaleDateString('en-IN'),
        r.shiftName,
        r.employeeName,
        r.machineNumber,
        r.nozzleNumber,
        r.fuelType,
        r.openingReading,
        r.closingReading,
        r.meterDifference,
        r.testingLiters,
        r.netLitresSold,
        r.fuelRate,
        r.salesAmount
      ]);
    } else if (reportType === 'financial') {
      const data = await getFinancialReport(dateRange);
      headers = ['Category', 'Component', 'Amount (INR)', 'Volume (Litres)'];
      rows = [
        ['Fuel Revenue', 'Petrol (MS)', data.revenueByFuel.petrolRevenue, data.revenueByFuel.petrolLitres],
        ['Fuel Revenue', 'Diesel (HSD)', data.revenueByFuel.dieselRevenue, data.revenueByFuel.dieselLitres],
        ['Fuel Revenue', 'Other Fuels', data.revenueByFuel.otherFuelRevenue, data.revenueByFuel.otherFuelLitres],
        ['Fuel Revenue', 'Total Fuel Sales', data.revenueByFuel.totalFuelRevenue, data.revenueByFuel.totalFuelLitres],
        ['Collections', 'Cash in Hand', data.paymentCollections.cash, ''],
        ['Collections', 'UPI Digital', data.paymentCollections.upi, ''],
        ['Collections', 'Card Payments', data.paymentCollections.card, ''],
        ['Collections', 'Fleet Card', data.paymentCollections.fleetCard, ''],
        ['Collections', 'Credit Indents (Udhaar)', data.paymentCollections.creditSales, ''],
        ['Cashflow', 'Credit Recoveries', data.cashFlowAndPnL.totalCreditCollectionsRecovered, ''],
        ['Cashflow', 'Approved Expenses', data.cashFlowAndPnL.totalExpenses, ''],
        ['Cashflow', 'OMC Purchases Cost', data.cashFlowAndPnL.totalPurchaseCost, ''],
        ['Cashflow', 'Outstanding Debtors', data.cashFlowAndPnL.totalOutstandingCredit, ''],
        ['Cashflow', 'Shift Reconciliation Variance', data.cashFlowAndPnL.netReconciliationDifference, ''],
        ['Cashflow', 'Net Operating Cashflow', data.cashFlowAndPnL.netCashFlow, '']
      ];
    } else if (reportType === 'employees') {
      const data = await getEmployeeReport(dateRange);
      headers = [
        'Employee',
        'Role',
        'Designation',
        'Shifts Worked',
        'Working Hours',
        'Total Litres',
        'Sales Amount (INR)',
        'Cash Collected',
        'UPI Collected',
        'Credit Sales',
        'Shortage/Excess'
      ];
      rows = data.employees.map((e) => [
        e.fullName,
        e.role,
        e.designation,
        e.numberOfShifts,
        e.workingHours,
        e.totalLitres,
        e.totalSales,
        e.cashCollection,
        e.upiCollection,
        e.creditSales,
        e.shortageAndExcess
      ]);
    } else if (reportType === 'stock') {
      const data = await getStockReport(dateRange);
      headers = [
        'Tank',
        'Fuel Code',
        'Fuel Name',
        'Capacity (L)',
        'Opening Stock',
        'Purchases (+)',
        'Sales (−)',
        'Testing (+)',
        'Adjustments (±)',
        'Expected Closing',
        'Physical DIP Stock',
        'Difference (Δ)',
        'Latest DIP (mm)'
      ];
      rows = data.tanks.map((t) => [
        t.tankIdentifier,
        t.fuelCode,
        t.fuelName,
        t.capacityLiters,
        t.openingStock,
        t.purchases,
        t.sales,
        t.testing,
        t.adjustments,
        t.expectedClosing,
        t.physicalStock,
        t.difference,
        t.latestDipMm || ''
      ]);
    } else if (reportType === 'history') {
      const data = await getAuditHistory({
        startDate: dateRange.startDate.toISOString(),
        endDate: dateRange.endDate.toISOString(),
        limit: 1000,
        maxLimit: 1000
      });
      headers = ['Timestamp', 'User', 'Role', 'Entity', 'Entity ID', 'Action', 'IP Address'];
      rows = data.logs.map((l) => [
        new Date(l.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
        l.user?.fullName || 'System',
        l.user?.role || '',
        l.entityName,
        l.entityId,
        l.action,
        l.ipAddress || ''
      ]);
    }

    const csvContent = generateCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    next(error);
  }
});

export default router;
export { router as reportsRouter };
