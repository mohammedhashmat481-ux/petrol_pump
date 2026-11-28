import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { usersRouter } from '../modules/users/users.routes.js';
import { stationRouter } from '../modules/station/station.routes.js';
import { fuelsRouter } from '../modules/fuels/fuels.routes.js';
import { tanksRouter } from '../modules/tanks/tanks.routes.js';
import { dispensersRouter } from '../modules/dispensers/dispensers.routes.js';
import { shiftsRouter } from '../modules/shifts/shifts.routes.js';
import { dashboardRouter } from '../modules/dashboard/dashboard.routes.js';
import { creditRouter } from '../modules/credit/credit.routes.js';
import { expensesRouter } from '../modules/expenses/expenses.routes.js';
import { attendanceRouter } from '../modules/attendance/attendance.routes.js';
import supplierRouter from '../modules/suppliers/supplier.routes.js';
import purchaseRouter from '../modules/purchases/purchase.routes.js';
import stockRouter from '../modules/stock/stock.routes.js';
import reportsRouter from '../modules/reports/reports.routes.js';
import { discrepancyRouter } from '../modules/discrepancies/discrepancy.routes.js';
import { ownerSummaryRouter } from '../modules/owner-summary/owner-summary.routes.js';
import { jobQueue } from '../core/jobQueue.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { requireRole } from '../middlewares/rbac.middleware.js';

const apiV1Router = Router();

apiV1Router.use('/auth', authRouter);
apiV1Router.use('/users', usersRouter);
apiV1Router.use('/station', stationRouter);
apiV1Router.use('/fuels', fuelsRouter);
apiV1Router.use('/tanks', tanksRouter);
apiV1Router.use('/dispensers', dispensersRouter);
apiV1Router.use('/shifts', shiftsRouter);
apiV1Router.use('/credit', creditRouter);
apiV1Router.use('/expenses', expensesRouter);
apiV1Router.use('/attendance', attendanceRouter);
apiV1Router.use('/suppliers', supplierRouter);
apiV1Router.use('/purchases', purchaseRouter);
apiV1Router.use('/stock', stockRouter);
apiV1Router.use('/reports', reportsRouter);
apiV1Router.use('/dashboard', dashboardRouter);
apiV1Router.use('/discrepancies', discrepancyRouter);
apiV1Router.use('/owner-summary', ownerSummaryRouter);

// Background job queue status (Owner / Manager)
apiV1Router.get('/jobs', authMiddleware, requireRole('OWNER', 'MANAGER'), (_req, res) => {
  res.json({ success: true, data: jobQueue.getStatus() });
});

// Health check
apiV1Router.get('/health', (_req, res) => {
  res.json({
    status: 'healthy',
    system: 'Petrol Pump Management System API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

export { apiV1Router };
