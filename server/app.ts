import 'dotenv/config';
import express, { type Express, type Request, type Response } from 'express';
import { securityHeaders } from './middleware';
import { adminRouter } from './routes/adminRoutes';
import { publicRouter } from './routes/publicRoutes';

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);

  // Capture raw body for webhook HMAC verification while parsing JSON
  app.use(
    '/api/webhooks/korapay',
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Higher JSON limit strictly for resized image upload route
  app.use('/api/admin/upload', express.json({ limit: '8mb' }));

  // Standard JSON limit for all other API routes
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'silv-wears' });
  });

  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
