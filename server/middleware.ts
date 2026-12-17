import type { NextFunction, Request, Response } from 'express';
import { adminAuth, adminDb, isFirestoreIamError, isVercelMissingCredentialsError } from './firebaseAdmin.js';
import { detectHostMode } from '../src/shared/domains.js';
import type { MailTeamMember } from '../src/shared/mailTypes.js';

export interface AdminRequest extends Request {
  adminEmail?: string;
  adminUid?: string;
  adminName?: string;
  isOwner?: boolean;
  userRole?: 'owner' | 'team';
}

export function getAdminAllowlist(): string[] {
  const envRaw = process.env.ADMIN_EMAILS?.trim();
  const base = envRaw
    ? envRaw.split(',')
    : ['admin@silvwears.com', 'samdenic01@gmail.com'];
  return base
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 3 && e.includes('@'));
}

export function securityHeaders(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.korapay.com")'
  );

  // Content Security Policy supporting Google Fonts, Firebase Auth, Cloudinary uploads/images, Korapay, and PWA Worker
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://korablobstorage.blob.core.windows.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://api.cloudinary.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://api.korapay.com https://*.firebaseapp.com https://apis.google.com",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://checkout.korapay.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.korapay.com",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);

  const reqHost =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0] ||
    req.get('host') ||
    '';
  const hostMode = detectHostMode(reqHost);
  if (
    hostMode === 'admin' ||
    hostMode === 'webmail' ||
    req.path.startsWith('/admin') ||
    req.path.startsWith('/api/admin')
  ) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }

  next();
}

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (req.headers['x-forwarded-for'] as string | undefined)
        ?.split(',')[0]
        ?.trim() ||
      req.ip ||
      'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const existing = rateBuckets.get(key) || { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((t) => t > cutoff);

    if (existing.timestamps.length >= options.max) {
      res.status(429).json({
        error: 'Too many requests. Please wait a few minutes and try again.',
      });
      return;
    }

    existing.timestamps.push(now);
    rateBuckets.set(key, existing);

    // Opportunistic memory hygiene
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.timestamps.every((t) => t <= cutoff)) {
          rateBuckets.delete(k);
        }
      }
    }

    next();
  };
}

async function verifyBearerToken(
  req: AdminRequest,
  res: Response
): Promise<{ email: string; uid: string; name?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return null;
  }

  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email || '').toLowerCase();

  // For third-party federated sign-ins (e.g. Google), enforce verified email
  const signInProvider = decoded.firebase?.sign_in_provider;
  if (signInProvider && signInProvider !== 'password' && !decoded.email_verified) {
    res.status(401).json({
      error: 'Email verification is required for access.',
      code: 'EMAIL_UNVERIFIED',
    });
    return null;
  }

  return {
    email,
    uid: decoded.uid,
    name: typeof decoded.name === 'string' ? decoded.name : undefined,
  };
}

export async function requireAdmin(
  req: AdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await verifyBearerToken(req, res);
    if (!user) return;

    const allowlist = getAdminAllowlist();
    if (!user.email || !allowlist.includes(user.email)) {
      res.status(401).json({
        error: 'Access denied. This account is not authorized as a store administrator.',
        code: 'ADMIN_FORBIDDEN',
      });
      return;
    }

    req.adminEmail = user.email;
    req.adminUid = user.uid;
    req.adminName = user.name || user.email.split('@')[0];
    req.isOwner = true;
    req.userRole = 'owner';
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

export async function requireTeamOrAdmin(
  req: AdminRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await verifyBearerToken(req, res);
    if (!user) return;

    const allowlist = getAdminAllowlist();
    if (user.email && allowlist.includes(user.email)) {
      req.adminEmail = user.email;
      req.adminUid = user.uid;
      req.adminName = user.name || user.email.split('@')[0];
      req.isOwner = true;
      req.userRole = 'owner';
      next();
      return;
    }

    if (user.email) {
      const teamSnap = await adminDb
        .collection('mail_team_members')
        .where('email', '==', user.email)
        .limit(1)
        .get();

      if (!teamSnap.empty) {
        const member = teamSnap.docs[0].data() as MailTeamMember;
        if (member.active) {
          req.adminEmail = user.email;
          req.adminUid = user.uid;
          req.adminName = member.name || user.name || user.email.split('@')[0];
          req.isOwner = false;
          req.userRole = 'team';
          next();
          return;
        }
      }
    }

    res.status(401).json({
      error: 'Access denied. Ask the store owner to grant webmail team access.',
      code: 'TEAM_FORBIDDEN',
    });
  } catch {
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

export function handleServerError(res: Response, err: unknown, fallbackMessage: string): void {
  if (isVercelMissingCredentialsError(err)) {
    res.status(500).json({
      error:
        'FIREBASE_SERVICE_ACCOUNT environment variable is not set in Vercel. Add your Firebase service account JSON in Vercel Project Settings → Environment Variables and redeploy.',
      code: 'VERCEL_CREDENTIALS_MISSING',
    });
    return;
  }
  if (isFirestoreIamError(err)) {
    res.status(500).json({
      error:
        'Firestore server access is waiting for IAM permission. Grant roles/datastore.user to ais-sandbox@ais-europe-west1-267b82424c7c4.iam.gserviceaccount.com in Google Cloud IAM for project desl-store, then refresh.',
      code: 'IAM_PERMISSION_REQUIRED',
    });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}
