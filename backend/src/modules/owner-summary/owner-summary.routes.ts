import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ownerSummaryService } from './owner-summary.service.js';
import { sendSuccess } from '../../core/response.js';
import { jobQueue } from '../../core/jobQueue.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { requireRole } from '../../middlewares/rbac.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();
router.use(authMiddleware);

const configSchema = z.object({
  body: z.object({
    summaryGenerationTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Must be in HH:mm format').optional(),
    autoFinalizeBusinessDay: z.boolean().optional()
  })
});

const dateQuerySchema = z.object({
  query: z.object({
    date: z.string().optional()
  })
});

const finalizeSchema = z.object({
  body: z.object({
    date: z.string().min(1, 'Date string is required')
  })
});

// GET /api/v1/owner-summary/config - Get summary generation configuration
router.get('/config', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const config = await ownerSummaryService.getConfig();
    return sendSuccess(res, config, 'Owner summary configuration retrieved');
  } catch (error) {
    next(error);
  }
});

// PUT /api/v1/owner-summary/config - Update configuration
router.put(
  '/config',
  requireRole('OWNER', 'MANAGER'),
  validate(configSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await ownerSummaryService.updateConfig(req.body);
      return sendSuccess(res, updated, 'Owner summary configuration updated');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/owner-summary/rebuild-async - Enqueue idempotent background summary rebuild
router.post(
  '/rebuild-async',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dateStr = req.body?.date ? String(req.body.date) : new Date().toISOString().split('T')[0];
      const job = jobQueue.enqueue(
        `owner-summary:${dateStr}`,
        `Rebuild Owner Daily Summary (${dateStr})`,
        async () => {
          await ownerSummaryService.getSummary(dateStr);
        }
      );
      return sendSuccess(res, job, 'Summary rebuild enqueued in background', 202);
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/owner-summary/latest - Get latest business day summary
router.get('/latest', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const summary = await ownerSummaryService.getSummary();
    return sendSuccess(res, summary, 'Latest business summary retrieved');
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/owner-summary/history - Historical daily summaries
router.get('/history', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 30;
    const history = await ownerSummaryService.getHistory(limit);
    return sendSuccess(res, history, 'Daily summary history retrieved');
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/owner-summary/export/excel - Download Excel summary
router.get('/export/excel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dateStr = req.query.date ? String(req.query.date) : undefined;
    const buffer = await ownerSummaryService.exportToExcel(dateStr);

    const filename = `owner-daily-summary-${dateStr || new Date().toISOString().split('T')[0]}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/owner-summary/generate - Re-calculate / generate summary
router.post(
  '/generate',
  requireRole('OWNER', 'MANAGER'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dateStr = req.body.date ? String(req.body.date) : undefined;
      const summary = await ownerSummaryService.generateDailySummary(dateStr);
      return sendSuccess(res, summary, 'Daily summary generated successfully');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/owner-summary/finalize - Finalize a business day
router.post(
  '/finalize',
  requireRole('OWNER', 'MANAGER'),
  validate(finalizeSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const summary = await ownerSummaryService.finalizeDay(req.body.date, req.user!.id);
      return sendSuccess(res, summary, 'Business day finalized successfully');
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/owner-summary - Query summary for specific date
router.get(
  '/',
  validate(dateQuerySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dateStr = req.query.date ? String(req.query.date) : undefined;
      const summary = await ownerSummaryService.getSummary(dateStr);
      return sendSuccess(res, summary, 'Daily business summary retrieved');
    } catch (error) {
      next(error);
    }
  }
);

export const ownerSummaryRouter = router;
