// Bump VERSION whenever offline.html changes.
const VERSION = 'v1';
const CACHE = `offline-${VERSION}`;
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache:'reload' bypasses the HTTP cache so we never store a stale copy
      .then((c) => c.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith('offline-') && k !== CACHE).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only page navigations. Everything else (JS, CSS, API, images) is untouched.
  if (req.mode !== 'navigate' || req.method !== 'GET') return;

  event.respondWith(
    (async () => {
      try {
        const preload = await event.preloadResponse;
        if (preload) return preload;
        // Any HTTP response (200, 404, 500) is returned as-is.
        // Only a network failure (fetch throws) reaches the catch below.
        return await fetch(req);
      } catch (err) {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(OFFLINE_URL);
        const headers = new Headers({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        if (cached) {
          return new Response(cached.body, { status: 503, statusText: 'Offline', headers });
        }
        return new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })()
  );
});
