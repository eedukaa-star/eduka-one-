import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { serverConfig } from './config.js';
import { AppError, errorHandler } from './middleware/errorHandler.js';
import { adminMerchantsRouter } from './routes/adminMerchants.js';
import { adminOfficialStoreRouter } from './routes/adminOfficialStore.js';
import { customerRouter } from './routes/customer.js';
import { customersReportsRouter } from './routes/customersAndReports.js';
import { debtsRouter } from './routes/debts.js';
import { deliveriesRouter } from './routes/deliveries.js';
import { healthRouter } from './routes/health.js';
import { marketplaceRouter } from './routes/marketplace.js';
import { meRouter } from './routes/me.js';
import { merchantsRouter } from './routes/merchants.js';
import { notificationsRouter } from './routes/notifications.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { posRouter } from './routes/pos.js';
import { productsRouter } from './routes/products.js';
import { shopsRouter } from './routes/shops.js';
import { staffRouter } from './routes/staff.js';
import { uploadsRouter } from './routes/uploads.js';

export interface CreateApiAppOptions {
  /**
   * When true (default, used by Vercel Serverless Functions), mounts the
   * centralized error handler immediately after API routes. When false
   * (used by server.ts), the host can mount Vite/static middleware first
   * and attach errorHandler last.
   */
  mountErrorHandler?: boolean;
}

/**
 * Builds the Express API application shared between the local/Node server
 * (`server.ts`) and Vercel Serverless Functions (`api/index.ts`).
 */
export function createApiApp(options: CreateApiAppOptions = {}): Express {
  const { mountErrorHandler = true } = options;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (compatible with AI Studio preview iframe).
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  // Strict CORS allowlist for API requests (never wildcard on authenticated endpoints).
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin');
    if (origin && serverConfig.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Mount uploads route before global 1mb json parser so it can enforce its own 8mb limit.
  app.use('/api', uploadsRouter);
  app.use(express.json({ limit: '1mb' }));

  // Mount API routes
  app.use('/api', healthRouter);
  app.use('/api', meRouter);
  app.use('/api', marketplaceRouter);
  app.use('/api', customerRouter);
  app.use('/api', merchantsRouter);
  app.use('/api', adminMerchantsRouter);
  app.use('/api', adminOfficialStoreRouter);
  app.use('/api', shopsRouter);
  app.use('/api', staffRouter);
  app.use('/api', productsRouter);
  app.use('/api', ordersRouter);
  app.use('/api', posRouter);
  app.use('/api', debtsRouter);
  app.use('/api', paymentsRouter);
  app.use('/api', deliveriesRouter);
  app.use('/api', customersReportsRouter);
  app.use('/api', notificationsRouter);

  // 404 for unknown API paths
  app.use('/api', (_req: Request, _res: Response, next: NextFunction) => {
    next(new AppError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  if (mountErrorHandler) {
    app.use(errorHandler);
  }

  return app;
}
