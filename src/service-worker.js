// Vite replaces the build markers with the exact public assets of this release.
const assets = __DAILY_ASSETS__;
const cacheName = '__DAILY_VERSION__';
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(assets.map((path) => new Request(path, { cache: 'reload' }))))
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('daily-shell-') && name !== cacheName)
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/.netlify/')
  )
    return;
  const navigation = request.mode === 'navigate';
  if (!navigation && !assets.includes(url.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      if (navigation) {
        try {
          return await fetch(request);
        } catch {
          return (await cache.match('/index.html')) ?? Response.error();
        }
      }
      return (await cache.match(url.pathname)) ?? fetch(request);
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window' });
      const focus = event.notification.tag.startsWith('focus-');
      const digest = event.notification.tag.startsWith('digest-');
      if (open.length) {
        open[0].postMessage({ type: 'daily-notice', focus, digest });
        return open[0].focus();
      }
      return self.clients.openWindow(
        digest ? '/notificaciones' : focus ? '/enfoque' : '/notificaciones?tipo=reminder'
      );
    })()
  );
});
