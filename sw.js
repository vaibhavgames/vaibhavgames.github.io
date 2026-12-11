const CACHE_NAME = 'vaibhav-games-v8';

const PRECACHE_URLS = [
  './',
  'index.html',
  'site.css',
  'pwa.js',
  'storage.js',
  'replay.js',
  'history-ui.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-192.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'arimaa/',
  'arimaa/index.html',
  'arimaa/engine.js',
  'arimaa/ai-worker.js',
  'arimaa/script.js',
  'arimaa/styles.css',
  'chess/',
  'chess/index.html',
  'chess/engine.js',
  'chess/script.js',
  'chess/styles.css',
  'draughts/',
  'draughts/index.html',
  'draughts/engine.js',
  'draughts/ai-worker.js',
  'draughts/script.js',
  'draughts/styles.css',
  'tic-tac-toe/',
  'tic-tac-toe/index.html',
  'tic-tac-toe/script.js',
  'tic-tac-toe/styles.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);

      const networkPromise = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic' && !response.redirected) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const networkResponse = await networkPromise;
      if (networkResponse) {
        return networkResponse;
      }

      if (request.mode === 'navigate') {
        const fallback = await cache.match('./');
        if (fallback) return fallback;
      }

      return Response.error();
    })
  );
});
