// Network first, cache as fallback: the app shell and the public match data stay
// readable offline. Authenticated requests are never cached.
const CACHE = 'krikbuzz-v1';
const PUBLIC_API = /^\/api\/matches\/demo(\/(leaderboard|chat|summary))?$/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/favicon.svg', '/manifest.webmanifest'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('Authorization')) return;
  if (url.pathname.startsWith('/api/') && !PUBLIC_API.test(url.pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch (error) {
        const cached = (await cache.match(request)) ?? (request.mode === 'navigate' && (await cache.match('/')));
        if (cached) return cached;
        throw error;
      }
    })(),
  );
});
