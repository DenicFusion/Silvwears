import 'dotenv/config';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { getFirebaseInitError } from './firebaseAdmin.js';
import { securityHeaders } from './middleware.js';
import {
  buildProductOgMeta,
  getPublicOrigin,
  injectOgMetaIntoHtml,
  readBaseHtmlTemplate,
  renderFallbackOgHtml,
} from './ogMeta.js';
import { adminRouter } from './routes/adminRoutes.js';
import { publicRouter } from './routes/publicRoutes.js';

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

  // Higher JSON limit strictly for AI synthesis route
  app.use('/api/admin/synthesize', express.json({ limit: '8mb' }));

  // Standard JSON limit for all other API routes
  app.use(express.json({ limit: '1mb' }));

  // Serve product-specific OpenGraph / Twitter meta HTML in Vercel & Node production
  app.get(
    ['/product/:slug', '/api/index', '/api/product-og'],
    async (req: Request, res: Response, next: NextFunction) => {
      const isVercelOrProd =
        Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
      const slug = String(
        req.params.slug || req.query.ogProduct || req.query.slug || ''
      ).trim();

      if (!slug) {
        next();
        return;
      }

      // In local Vite dev mode, let server.ts handle /product/:slug via vite.transformIndexHtml
      if (!isVercelOrProd && req.path.startsWith('/product/')) {
        next();
        return;
      }

      try {
        const origin = getPublicOrigin(req);
        const meta = await buildProductOgMeta(slug, origin);
        const template = readBaseHtmlTemplate();
        const html = template
          ? injectOgMetaIntoHtml(template, meta)
          : renderFallbackOgHtml(meta);

        res
          .status(200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .setHeader(
            'Cache-Control',
            'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
          )
          .send(html);
      } catch {
        next();
      }
    }
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    const firebaseError = getFirebaseInitError();
    res.json({
      ok: true,
      service: 'silv-wears',
      firebaseConfigured: !firebaseError,
      ...(firebaseError ? { firebaseError } : {}),
    });
  });

  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

