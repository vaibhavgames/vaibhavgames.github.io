const CACHE_NAME = 'vaibhav-games-v22';
const ENGINE_CACHE_NAME = 'vaibhav-games-engines-v1';

const PRECACHE_URLS = [
  './',
  'index.html',
  '404.html',
  'site.css',
  'theme.js',
  'sounds.js',
  'pieces.js',
  'pwa.js',
  'clock.js',
  'board-drag.js',
  'board-nav.js',
  'glicko2.js',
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
  'chess/fallback-worker.js',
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
  'tic-tac-toe/styles.css',
  'othello/',
  'othello/index.html',
  'othello/engine.js',
  'othello/script.js',
  'othello/styles.css',
  'connect-four/',
  'connect-four/index.html',
  'connect-four/engine.js',
  'connect-four/script.js',
  'connect-four/styles.css',
  'shogi/',
  'shogi/index.html',
  'shogi/engine.js',
  'shogi/script.js',
  'shogi/styles.css',
  'go/',
  'go/index.html',
  'go/engine.js',
  'go/script.js',
  'go/styles.css'
];

const ENGINE_URLS = [
  'arimaa/engines/sharp.js',
  'arimaa/engines/sharp.wasm',
  'chess/engines/stockfish-19-lite-single.js',
  'chess/engines/stockfish-19-lite-single.wasm',
  'draughts/engines/scan.js',
  'draughts/engines/scan.wasm'
];

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const scope = self.registration.scope;
  await Promise.all(
    PRECACHE_URLS.map(async (relUrl) => {
      const absUrl = new URL(relUrl, scope).href;
      // Bypass browser HTTP cache so all precached files come from the same deploy.
      const resp = await fetch(new Request(absUrl, { cache: 'reload' }));
      if (!resp || !resp.ok) {
        throw new Error(`Failed to precache ${relUrl} (${resp ? resp.status : 'network error'})`);
      }
      await cache.put(absUrl, resp);
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAppShell()
      .then(() => self.skipWaiting())
  );
});

function isEngineUrl(href) {
  const scope = self.registration.scope;
  for (const relUrl of ENGINE_URLS) {
    if (new URL(relUrl, scope).href === href) return true;
  }
  return false;
}

async function migrateEnginesFromOldCaches() {
  const keys = await caches.keys();
  const engineCache = await caches.open(ENGINE_CACHE_NAME);
  const scope = self.registration.scope;
  for (const key of keys) {
    if (key === CACHE_NAME || key === ENGINE_CACHE_NAME) continue;
    const oldCache = await caches.open(key);
    for (const relUrl of ENGINE_URLS) {
      const absUrl = new URL(relUrl, scope).href;
      const alreadyInEngine = await engineCache.match(absUrl);
      if (!alreadyInEngine) {
        const oldMatch = await oldCache.match(absUrl);
        if (oldMatch) {
          await engineCache.put(absUrl, oldMatch.clone());
        }
      }
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    migrateEnginesFromOldCaches()
      .catch(() => {})
      .then(() => caches.keys())
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== ENGINE_CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isIconUrl(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  return url.pathname.startsWith(`${scopePath}icons/`);
}

function buildRevalidatedRequest(request) {
  try {
    return new Request(request, { cache: 'no-cache' });
  } catch {
    return request;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const accept = request.headers.get('accept') || '';
  const isNavigation = request.mode === 'navigate' || accept.includes('text/html');

  if (isNavigation) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic' && !networkResponse.redirected) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached = await cache.match(request, { ignoreSearch: true });
          if (cached) return cached;

          const fallback = await cache.match(new URL('./', self.registration.scope).href);
          if (fallback) return fallback;

          return Response.error();
        }
      })
    );
    return;
  }

  // Serve heavy WASM/engine binaries cache-first so cached loads do not re-fetch megabytes in the background.
  if (isEngineUrl(request.url)) {
    event.respondWith(
      caches.open(ENGINE_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && networkResponse.type === 'basic' && !networkResponse.redirected) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // Static icon assets can safely use stale-while-revalidate.
  if (isIconUrl(url)) {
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
        return networkResponse || Response.error();
      })
    );
    return;
  }

  // Network-first with HTTP cache revalidation prevents mismatched JS/CSS versions across deploys.
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const networkResponse = await fetch(buildRevalidatedRequest(request));
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic' && !networkResponse.redirected) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(request);
        return cached || Response.error();
      }
    })
  );
});

async function checkOfflineEnginesStatus() {
  const cache = await caches.open(ENGINE_CACHE_NAME);
  let cachedCount = 0;
  for (const relUrl of ENGINE_URLS) {
    const absUrl = new URL(relUrl, self.registration.scope).href;
    const match = await cache.match(absUrl);
    if (match) cachedCount += 1;
  }
  return { cachedCount, totalCount: ENGINE_URLS.length, ready: cachedCount === ENGINE_URLS.length };
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];

  if (data.type === 'GET_ENGINE_CONFIG') {
    if (port) {
      port.postMessage({ ok: true, engineCacheName: ENGINE_CACHE_NAME, engineUrls: ENGINE_URLS });
    }
    return;
  }

  if (data.type === 'CHECK_OFFLINE_ENGINES') {
    event.waitUntil(
      checkOfflineEnginesStatus()
        .then((res) => {
          if (port) port.postMessage({ ok: true, ...res });
        })
        .catch((err) => {
          if (port) port.postMessage({ ok: false, error: String(err) });
        })
    );
    return;
  }

  if (data.type === 'CACHE_OFFLINE_ENGINES') {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(ENGINE_CACHE_NAME);
        let cachedCount = 0;
        for (const relUrl of ENGINE_URLS) {
          const absUrl = new URL(relUrl, self.registration.scope).href;
          let match = await cache.match(absUrl);
          if (!match) {
            const resp = await fetch(absUrl);
            if (!resp || !resp.ok || resp.type !== 'basic' || resp.redirected) {
              throw new Error(`Failed to fetch ${relUrl} (${resp ? resp.status : 'network error'})`);
            }
            await cache.put(absUrl, resp.clone());
          }
          cachedCount += 1;
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage({
              type: 'ENGINE_CACHE_PROGRESS',
              cachedCount,
              totalCount: ENGINE_URLS.length,
            });
          }
        }
        return { ok: true, cachedCount, totalCount: ENGINE_URLS.length, ready: true };
      })()
        .then((res) => {
          if (port) port.postMessage(res);
        })
        .catch((err) => {
          if (port) port.postMessage({ ok: false, error: String(err) });
        })
    );
  }
});
