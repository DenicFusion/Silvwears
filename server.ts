import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { securityHeaders } from './server/middleware';
import { adminRouter } from './server/routes/adminRoutes';
import { publicRouter } from './server/routes/publicRoutes';
import { releaseExpiredOrders } from './server/storeService';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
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

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(500).send('Application build not found. Run npm run build.');
      }
    });
  }

  // Scheduled cleanup every 5 minutes to release 30-minute unpaid reservations
  setInterval(() => {
    releaseExpiredOrders().catch(() => {});
  }, 5 * 60 * 1000).unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Silv Wears server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Silv Wears server:', err);
  process.exit(1);
});
