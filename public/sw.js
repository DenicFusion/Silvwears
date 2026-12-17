const CACHE_VERSION = 'v2';
const CACHE_NAME = `silvwears-${self.location.host}-${CACHE_VERSION}`;
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  OFFLINE_URL,
  '/favicon.svg?v=3',
  '/favicon-192x192.png?v=3',
  '/pwa/store-192.png?v=1',
  '/pwa/admin-192.png?v=1',
  '/pwa/mail-192.png?v=1',
];

const NEVER_CACHE_PATH_PREFIXES = [
  '/api/',
  '/__/auth/',
];

const NEVER_CACHE_HOSTS = [
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firestore.googleapis.com',
  'api.korapay.com',
  'checkout.korapay.com',
  'api.resend.com',
  'api.cloudinary.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(`silvwears-${self.location.host}-`) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  if (NEVER_CACHE_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) {
    return true;
  }
  if (url.origin === self.location.origin) {
    if (NEVER_CACHE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      return true;
    }
  }
  return false;
}

function isCacheableStaticRequest(url) {
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    return true;
  }
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/pwa/') ||
    url.pathname.startsWith('/src/assets/') ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname) ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (shouldBypassCache(url)) return;

  // Navigation requests: network-first with dark offline fallback (never serve stale inbox/admin data)
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cachedOffline = await caches.match(OFFLINE_URL);
          if (cachedOffline) return cachedOffline;
          return new Response(
            '<!doctype html><html><body style="background:#111522;color:#eef0f5;font-family:sans-serif;display:grid;place-items:center;min-height:100vh"><div><h1>Offline</h1><p>Check your connection and try again.</p></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  // App shell static assets & fonts: stale-while-revalidate
  if (isCacheableStaticRequest(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && (response.type === 'basic' || response.type === 'cors')) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        return net || new Response('', { status: 504 });
      })()
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Silv Wears Mail',
    body: 'You have a new customer message.',
    url: '/',
    icon: '/pwa/mail-192.png',
    badge: '/pwa/mail-192.png',
    tag: 'silv-mail',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      tag: payload.tag,
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && targetUrl) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // ignore cross-origin navigate error
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
