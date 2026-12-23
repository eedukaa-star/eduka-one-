import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverConfig } from './server/config.ts';
import { AppError, errorHandler } from './server/middleware/errorHandler.ts';
import { adminMerchantsRouter } from './server/routes/adminMerchants.ts';
import { customerRouter } from './server/routes/customer.ts';
import { customersReportsRouter } from './server/routes/customersAndReports.ts';
import { debtsRouter } from './server/routes/debts.ts';
import { deliveriesRouter } from './server/routes/deliveries.ts';
import { healthRouter } from './server/routes/health.ts';
import { marketplaceRouter } from './server/routes/marketplace.ts';
import { meRouter } from './server/routes/me.ts';
import { merchantsRouter } from './server/routes/merchants.ts';
import { notificationsRouter } from './server/routes/notifications.ts';
import { ordersRouter } from './server/routes/orders.ts';
import { paymentsRouter } from './server/routes/payments.ts';
import { posRouter } from './server/routes/pos.ts';
import { productsRouter } from './server/routes/products.ts';
import { shopsRouter } from './server/routes/shops.ts';
import { staffRouter } from './server/routes/staff.ts';
import { uploadsRouter } from './server/routes/uploads.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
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

  if (!serverConfig.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error handler
  app.use(errorHandler);

  app.listen(serverConfig.port, '0.0.0.0', () => {
    console.log(
      `[E-Duka] Server running on http://localhost:${serverConfig.port} (${serverConfig.isProduction ? 'production' : 'development'})`
    );
  });
}

void startServer();
