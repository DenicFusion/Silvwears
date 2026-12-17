export type HostMode = 'store' | 'admin' | 'webmail';

function readEnv(key: string): string {
  try {
    const metaEnv = (
      import.meta as unknown as { env?: Record<string, string | undefined> }
    )?.env;
    const fromVite = metaEnv?.[`VITE_${key}`] || metaEnv?.[key];
    if (typeof fromVite === 'string' && fromVite.trim()) {
      return fromVite.trim();
    }
  } catch {
    // ignore in non-Vite Node runtime
  }
  try {
    if (typeof process !== 'undefined' && process.env) {
      const fromNode = process.env[key] || process.env[`VITE_${key}`];
      if (typeof fromNode === 'string' && fromNode.trim()) {
        return fromNode.trim();
      }
    }
  } catch {
    // ignore in browser runtime
  }
  return '';
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function normalizeOrigin(raw: string, fallbackHost: string): string {
  if (!raw || raw === 'MY_APP_URL') {
    return `https://${fallbackHost}`;
  }
  const clean = stripTrailingSlash(raw);
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean;
  }
  return `https://${clean}`;
}

export const SITE_DOMAIN =
  readEnv('SITE_DOMAIN').replace(/^https?:\/\//i, '').replace(/\/+$/, '') ||
  'silvwears.emzt.cc';

export const PUBLIC_ORIGIN = normalizeOrigin(
  readEnv('PUBLIC_ORIGIN') || readEnv('SITE_URL'),
  SITE_DOMAIN
);

export const ADMIN_ORIGIN = normalizeOrigin(
  readEnv('ADMIN_ORIGIN'),
  `admin.${SITE_DOMAIN}`
);

export const WEBMAIL_ORIGIN = normalizeOrigin(
  readEnv('WEBMAIL_ORIGIN'),
  `webmail.${SITE_DOMAIN}`
);

export const MAIL_DOMAIN =
  readEnv('MAIL_DOMAIN').replace(/^https?:\/\//i, '').replace(/\/+$/, '') ||
  'silvwear.emzt.cc';

export const SUPPORT_EMAIL =
  readEnv('SUPPORT_EMAIL') || `support@${MAIL_DOMAIN}`;

export const ALLOWED_FROM_PREFIXES = [
  'support',
  'orders',
  'hello',
  'concierge',
  'silvwear',
] as const;

export function buildMailAddress(prefix: string = 'support'): string {
  const cleanPrefix = prefix
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  return `${cleanPrefix || 'support'}@${MAIL_DOMAIN}`;
}

/**
 * Detects which app surface should serve a request/browser view from the host's first label:
 * - host starting with "admin."   -> 'admin'
 * - host starting with "webmail." -> 'webmail'
 * - anything else                 -> 'store'
 */
export function detectHostMode(hostOrUrl?: string | null): HostMode {
  if (!hostOrUrl) return 'store';
  let hostname = String(hostOrUrl).trim().toLowerCase();
  if (!hostname) return 'store';

  if (hostname.includes('://')) {
    try {
      hostname = new URL(hostname).hostname.toLowerCase();
    } catch {
      hostname = hostname.replace(/^https?:\/\//, '').split('/')[0] || '';
    }
  } else {
    hostname = hostname.split('/')[0] || '';
  }

  // Drop port if present
  hostname = hostname.split(':')[0]?.trim() || '';
  if (!hostname) return 'store';

  const firstLabel = hostname.split('.')[0] || '';
  if (firstLabel === 'admin') return 'admin';
  if (firstLabel === 'webmail') return 'webmail';
  return 'store';
}

export function getOriginForHostMode(mode: HostMode): string {
  if (mode === 'admin') return ADMIN_ORIGIN;
  if (mode === 'webmail') return WEBMAIL_ORIGIN;
  return PUBLIC_ORIGIN;
}
