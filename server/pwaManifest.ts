import type { Request } from 'express';
import {
  ADMIN_ORIGIN,
  detectHostMode,
  PUBLIC_ORIGIN,
  WEBMAIL_ORIGIN,
  type HostMode,
} from '../src/shared/domains.js';

export function resolveRequestHost(req: Request): string {
  const forwarded = (req.headers['x-forwarded-host'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  return forwarded || req.get('host') || '';
}

export interface HostManifestConfig {
  mode: HostMode;
  id: string;
  name: string;
  shortName: string;
  description: string;
  themeColor: string;
  backgroundColor: string;
  appleTouchIcon: string;
  icon192: string;
  icon512: string;
  iconMaskable512: string;
  origin: string;
}

export function getHostPwaConfig(hostOrMode: string | HostMode): HostManifestConfig {
  const mode: HostMode =
    hostOrMode === 'admin' || hostOrMode === 'webmail' || hostOrMode === 'store'
      ? hostOrMode
      : detectHostMode(hostOrMode);

  if (mode === 'admin') {
    return {
      mode: 'admin',
      id: '/?pwa=admin',
      name: 'Silv Wears Admin',
      shortName: 'SW Admin',
      description: 'Orders, catalog, expenses, analytics, and team management for Silv Wears.',
      themeColor: '#0E1017',
      backgroundColor: '#0E1017',
      appleTouchIcon: '/pwa/admin-apple-touch-icon.png?v=1',
      icon192: '/pwa/admin-192.png?v=1',
      icon512: '/pwa/admin-512.png?v=1',
      iconMaskable512: '/pwa/admin-maskable-512.png?v=1',
      origin: ADMIN_ORIGIN,
    };
  }

  if (mode === 'webmail') {
    return {
      mode: 'webmail',
      id: '/?pwa=webmail',
      name: 'Silv Wears Mail',
      shortName: 'SW Mail',
      description: 'Support inbox, threaded replies, team assignments, and broadcasts for Silv Wears.',
      themeColor: '#0B1120',
      backgroundColor: '#0B1120',
      appleTouchIcon: '/pwa/mail-apple-touch-icon.png?v=1',
      icon192: '/pwa/mail-192.png?v=1',
      icon512: '/pwa/mail-512.png?v=1',
      iconMaskable512: '/pwa/mail-maskable-512.png?v=1',
      origin: WEBMAIL_ORIGIN,
    };
  }

  return {
    mode: 'store',
    id: '/',
    name: 'Silv Wears',
    shortName: 'Silv Wears',
    description: 'Clothing and accessories for women, men, and kids. Shop online with Korapay or order via WhatsApp.',
    themeColor: '#111522',
    backgroundColor: '#111522',
    appleTouchIcon: '/pwa/store-apple-touch-icon.png?v=1',
    icon192: '/pwa/store-192.png?v=1',
    icon512: '/pwa/store-512.png?v=1',
    iconMaskable512: '/pwa/store-maskable-512.png?v=1',
    origin: PUBLIC_ORIGIN,
  };
}

export function buildManifestJson(host: string) {
  const cfg = getHostPwaConfig(host);
  return {
    id: cfg.id,
    name: cfg.name,
    short_name: cfg.shortName,
    description: cfg.description,
    start_url: '/',
    scope: '/',
    display: 'standalone' as const,
    orientation: 'portrait-primary' as const,
    background_color: cfg.backgroundColor,
    theme_color: cfg.themeColor,
    categories:
      cfg.mode === 'store'
        ? ['shopping', 'lifestyle']
        : ['business', 'productivity'],
    icons: [
      {
        src: cfg.icon192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: cfg.icon512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: cfg.iconMaskable512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function injectHostPwaTagsIntoHtml(html: string, host: string): string {
  const cfg = getHostPwaConfig(host);
  const pwaMeta = [
    `<link rel="manifest" href="/manifest.webmanifest" />`,
    `<meta name="theme-color" content="${cfg.themeColor}" />`,
    `<meta name="apple-mobile-web-app-capable" content="yes" />`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`,
    `<meta name="apple-mobile-web-app-title" content="${cfg.shortName}" />`,
    `<meta name="mobile-web-app-capable" content="yes" />`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${cfg.appleTouchIcon}" />`,
    ...(cfg.mode !== 'store'
      ? [`<meta name="robots" content="noindex, nofollow, noarchive" />`]
      : []),
  ].join('\n    ');

  let out = html
    .replace(/<link[^>]+rel=["']manifest["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+name=["']theme-color["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+name=["']apple-mobile-web-app-[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+name=["']mobile-web-app-capable["'][^>]*>\s*/gi, '')
    .replace(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>\s*/gi, '');

  if (cfg.mode !== 'store') {
    out = out
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${cfg.name}</title>`)
      .replace(/<meta[^>]+name=["']robots["'][^>]*>\s*/gi, '');
  }

  if (out.includes('</head>')) {
    out = out.replace('</head>', `    ${pwaMeta}\n  </head>`);
  }

  return out;
}
