import 'dotenv/config';
import fs from 'fs';
import path from 'path';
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
import {
  buildManifestJson,
  injectHostPwaTagsIntoHtml,
  resolveRequestHost,
} from './pwaManifest.js';
import { adminRouter } from './routes/adminRoutes.js';
import { mailAdminRouter } from './routes/mailAdminRoutes.js';
import { mailWebhookRouter } from './routes/mailWebhookRoutes.js';
import { publicRouter } from './routes/publicRoutes.js';

const FALLBACK_BIMI_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg version="1.2" baseProfile="tiny-ps" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <title>Silv Wears</title>
  <rect width="64" height="64" fill="#1B2140"/>
  <path d="M25 24V19a7 7 0 0 1 14 0V24" fill="none" stroke="#E6EAF5" stroke-width="4" stroke-linecap="round"/>
  <path d="M14 23H50L53 54H11Z" fill="#F4F6FB" stroke="#F4F6FB" stroke-width="2" stroke-linejoin="round"/>
  <g fill="none" stroke="#1B2140" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M29 33C29 29.500 19 29.500 19 34.500C19 39.500 29 38.500 29 43.500C29 48 19 48 19 44.500"/>
    <path d="M32 31L36 47L39.500 36L43 47L47 31"/>
  </g>
</svg>
`;

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);

  const captureRawBodyVerify = (req: Request, _res: Response, buf: Buffer) => {
    (req as Request & { rawBody?: Buffer }).rawBody = buf;
  };

  // Capture raw bodies for HMAC/Svix webhook verification before standard JSON parsing
  app.use(
    ['/api/webhooks/korapay', '/api/inbound-email', '/api/webhooks/resend'],
    express.json({
      limit: '2mb',
      verify: captureRawBodyVerify,
    })
  );

  // Higher JSON limit strictly for AI synthesis and mail attachments/broadcasts
  app.use(
    ['/api/admin/synthesize', '/api/admin/mail'],
    express.json({ limit: '8mb' })
  );

  // Standard JSON limit for all other API routes
  app.use(express.json({ limit: '1mb' }));

  // Host BIMI SVG Tiny PS logo with explicit headers
  app.get('/bimi-logo.svg', (_req: Request, res: Response) => {
    const candidates = [
      path.resolve(process.cwd(), 'public', 'bimi-logo.svg'),
      path.resolve(process.cwd(), 'dist', 'bimi-logo.svg'),
    ];
    let svgContent = FALLBACK_BIMI_SVG;
    for (const filePath of candidates) {
      try {
        if (fs.existsSync(filePath)) {
          svgContent = fs.readFileSync(filePath, 'utf8');
          break;
        }
      } catch {
        // fallback to embedded SVG Tiny PS
      }
    }
    res
      .status(200)
      .setHeader('Content-Type', 'image/svg+xml; charset=utf-8')
      .setHeader('Access-Control-Allow-Origin', '*')
      .setHeader('Cache-Control', 'public, max-age=86400')
      .send(svgContent);
  });

  // Dynamic host-aware Web App Manifest (Store vs Admin vs Webmail)
  app.get(['/manifest.webmanifest', '/api/manifest'], (req: Request, res: Response) => {
    const host = resolveRequestHost(req);
    const manifest = buildManifestJson(host);
    res
      .status(200)
      .setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=120')
      .send(JSON.stringify(manifest, null, 2));
  });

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

      if (!isVercelOrProd && req.path.startsWith('/product/')) {
        next();
        return;
      }

      try {
        const host = resolveRequestHost(req);
        const origin = getPublicOrigin(req);
        const meta = await buildProductOgMeta(slug, origin);
        const template = readBaseHtmlTemplate();
        const withOg = template
          ? injectOgMetaIntoHtml(template, meta)
          : renderFallbackOgHtml(meta);
        const html = injectHostPwaTagsIntoHtml(withOg, host);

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

  app.use('/api', mailWebhookRouter);
  app.use('/api/admin/mail', mailAdminRouter);
  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // In Vercel serverless fallback (rewritten SPA requests when ?spa=1 or non-API paths arrive),
  // serve host-tagged HTML (injecting admin/webmail apple-touch-icon, title & manifest).
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    const isVercelOrProd =
      Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
    if (!isVercelOrProd) {
      next();
      return;
    }
    const template = readBaseHtmlTemplate();
    if (!template) {
      next();
      return;
    }
    const host = resolveRequestHost(req);
    const html = injectHostPwaTagsIntoHtml(template, host);
    res
      .status(200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .setHeader('Cache-Control', 'no-cache, must-revalidate')
      .send(html);
  });

  return app;
}
