// Cache the app shell only. Never cache API requests or vault/user data.
const CACHE = 'portfolio-shell-v2';
const shellAsset = (url) => url.origin === self.location.origin && (
  ['_expo/static/', 'assets/node_modules/', 'assets/assets/'].some((dir) =>
    url.pathname.startsWith(new URL(dir, self.registration.scope).pathname)
  )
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
      if (!shellAsset(url) || await cache.match(url.href)) return;
      const response = await fetch(url.href);
      if (response.ok) await cache.put(url.href, response);
    } catch (_) { /* Offline assets already cached remain available. */ }
  }))));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const root = new URL('./', self.registration.scope);
  const navigation = request.mode === 'navigate' &&
    (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html');
  if (!navigation && !shellAsset(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (!navigation) {
      const cached = await cache.match(request);
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok && (!navigation || response.headers.get('content-type')?.includes('text/html'))) {
        await cache.put(navigation ? root.href : request, response.clone());
      }
      return response;
    } catch (error) {
      if (navigation) return (await cache.match(root.href)) || Response.error();
      throw error;
    }
  })());
});
