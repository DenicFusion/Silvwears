import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createApiApp } from './server/app.js';
import { registerWebPushLoader } from './server/mail/pushService.js';
import {
  buildProductOgMeta,
  getPublicOrigin,
  injectOgMetaIntoHtml,
} from './server/ogMeta.js';
import {
  injectHostPwaTagsIntoHtml,
  resolveRequestHost,
} from './server/pwaManifest.js';
import { releaseExpiredOrders } from './server/storeService.js';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  registerWebPushLoader(() => import('web-push'));
  const app = createApiApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/product/:slug', async (req: Request, res: Response, next) => {
      const slug = String(req.params.slug || '').trim();
      const indexPath = path.resolve(process.cwd(), 'index.html');
      if (!slug || !fs.existsSync(indexPath)) {
        next();
        return;
      }
      try {
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const meta = await buildProductOgMeta(slug, getPublicOrigin(req));
        const withOg = injectOgMetaIntoHtml(rawHtml, meta);
        const withPwa = injectHostPwaTagsIntoHtml(withOg, resolveRequestHost(req));
        const transformed = await vite.transformIndexHtml(
          req.originalUrl,
          withPwa
        );
        res
          .status(200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .send(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);

    app.use('*', async (req: Request, res: Response, next) => {
      const accept = req.headers.accept || '';
      if (!accept.includes('text/html') || req.path.startsWith('/api')) {
        next();
        return;
      }
      const indexPath = path.resolve(process.cwd(), 'index.html');
      if (!fs.existsSync(indexPath)) {
        next();
        return;
      }
      try {
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const withPwa = injectHostPwaTagsIntoHtml(rawHtml, resolveRequestHost(req));
        const transformed = await vite.transformIndexHtml(req.originalUrl, withPwa);
        res
          .status(200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .send(transformed);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const html = injectHostPwaTagsIntoHtml(rawHtml, resolveRequestHost(req));
        res
          .status(200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .setHeader('Cache-Control', 'no-cache, must-revalidate')
          .send(html);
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
