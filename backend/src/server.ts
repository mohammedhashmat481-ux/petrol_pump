import express from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import { apiV1Router } from './routes/index.js';
import { errorHandler } from './middlewares/errorHandler.middleware.js';
import { compressResponse } from './middlewares/compress.middleware.js';
import { rateLimit } from './middlewares/rateLimit.middleware.js';

const app = express();
app.set('trust proxy', 1);

// Standard middlewares
app.use(cors({
  origin: true,
  credentials: true
}));
app.use(compressResponse);
app.use(rateLimit(300, 60_000));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mount API v1 router
app.use('/api/v1', apiV1Router);

// Catch-all 404 handler for API routes
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    statusCode: 404,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `The requested endpoint ${req.method} ${req.originalUrl} was not found.`
    }
  });
});

// Central error handling middleware
app.use(errorHandler);

// Only listen if this file is run directly
if (process.env.NODE_ENV !== 'test') {
  app.listen(config.port, () => {
    console.log(`⛽ Petrol Pump Management System API running at http://localhost:${config.port}/api/v1`);
    console.log(`📡 Health Check: http://localhost:${config.port}/api/v1/health`);
    console.log(`🕒 System Timezone: ${config.business.timezone}`);
  });
}

export { app };
