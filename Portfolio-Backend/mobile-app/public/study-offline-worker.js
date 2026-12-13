// Cache the app shell only. Never cache API requests or vault/user data.
const CACHE = 'portfolio-shell-v1';
const shellAsset = (url) => url.origin === self.location.origin && (
  url.pathname.includes('/_expo/static/') || url.pathname.includes('/assets/node_modules/') ||
  url.pathname.includes('/assets/assets/')
);
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request('./', { cache: 'reload' }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith('portfolio-shell-') && name !== CACHE).map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_ASSETS' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(event.data.urls.map(async (value) => {
    try {
      const url = new URL(value, self.location.href);
      if (!shellAsset(url)) return;
      const response = await fetch(url.href);
      if (response.ok) await cache.put(url.href, response);
    } catch (_) { /* Offline assets already cached remain available. */ }
  }))));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE).then((cache) => cache.put('./', response.clone()));
      return response;
    }).catch(() => caches.match('./')));
  } else if (shellAsset(url)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
      return response;
    })));
  }
});
