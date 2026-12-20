(function (root) {
  "use strict";

  const ENGINE_CACHE_NAME = "vaibhav-games-engines-v1";
  const ENGINE_URLS = [
    "arimaa/engines/sharp.js",
    "arimaa/engines/sharp.wasm",
    "chess/engines/stockfish-19-lite-single.js",
    "chess/engines/stockfish-19-lite-single.wasm",
    "draughts/engines/scan.js",
    "draughts/engines/scan.wasm",
  ];

  function getScopeUrl() {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    return manifestLink ? new URL("./", manifestLink.href).href : new URL("/", window.location.href).href;
  }

  function postSwRpc(sw, payload) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error("Service worker timeout")), 120000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(event.data || { ok: false });
      };
      try {
        sw.postMessage(payload, [channel.port2]);
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  async function getActiveSw() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const reg = typeof navigator.serviceWorker.getRegistration === "function"
        ? await navigator.serviceWorker.getRegistration()
        : null;
      if (!reg) return navigator.serviceWorker.controller || null;
      if (reg.active) return reg.active;
      const readyReg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      return (readyReg && readyReg.active) || navigator.serviceWorker.controller || null;
    } catch {
      return null;
    }
  }

  async function getEngineConfig(sw) {
    if (sw) {
      try {
        const cfg = await postSwRpc(sw, { type: "GET_ENGINE_CONFIG" });
        if (cfg && cfg.ok && cfg.engineCacheName && Array.isArray(cfg.engineUrls)) {
          return { cacheName: cfg.engineCacheName, urls: cfg.engineUrls };
        }
      } catch {
        // Fallback to local constants below.
      }
    }
    return { cacheName: ENGINE_CACHE_NAME, urls: ENGINE_URLS };
  }

  async function checkOfflineEngines() {
    const sw = await getActiveSw();
    if (sw) {
      try {
        const res = await postSwRpc(sw, { type: "CHECK_OFFLINE_ENGINES" });
        if (res && res.ok) return res;
      } catch {
        // Fallback to direct CacheStorage inspection below.
      }
    }
    if (typeof caches === "undefined") {
      return { ok: false, cachedCount: 0, totalCount: ENGINE_URLS.length, ready: false, supported: false };
    }
    const { cacheName, urls } = await getEngineConfig(sw);
    const scope = getScopeUrl();
    const cache = await caches.open(cacheName);
    let cachedCount = 0;
    for (const rel of urls) {
      const match = await cache.match(new URL(rel, scope).href);
      if (match) cachedCount += 1;
    }
    return {
      ok: true,
      supported: true,
      cachedCount,
      totalCount: urls.length,
      ready: cachedCount === urls.length,
    };
  }

  async function cacheOfflineEngines(onProgress) {
    let sw = null;
    if ("serviceWorker" in navigator) {
      const progressListener = (event) => {
        const data = event.data || {};
        if (data.type === "ENGINE_CACHE_PROGRESS" && typeof onProgress === "function") {
          onProgress(data.cachedCount, data.totalCount);
        }
      };
      navigator.serviceWorker.addEventListener("message", progressListener);
      try {
        sw = await getActiveSw();
        if (sw) {
          const res = await postSwRpc(sw, { type: "CACHE_OFFLINE_ENGINES" });
          if (res && res.ok) return res;
        }
      } catch {
        // Fallback to direct CacheStorage download below.
      } finally {
        navigator.serviceWorker.removeEventListener("message", progressListener);
      }
    }

    if (typeof caches === "undefined") {
      return { ok: false, error: "Offline Cache API is unavailable in this browser." };
    }

    try {
      const { cacheName, urls } = await getEngineConfig(sw);
      const scope = getScopeUrl();
      const cache = await caches.open(cacheName);
      let cachedCount = 0;
      for (const rel of urls) {
        const url = new URL(rel, scope).href;
        const existing = await cache.match(url);
        if (!existing) {
          const resp = await fetch(url);
          if (!resp || !resp.ok || resp.type !== "basic" || resp.redirected) {
            return { ok: false, error: `Failed to download ${rel} (${resp ? resp.status : "network error"}).` };
          }
          await cache.put(url, resp.clone());
        }
        cachedCount += 1;
        if (typeof onProgress === "function") {
          onProgress(cachedCount, urls.length);
        }
      }
      return { ok: true, cachedCount, totalCount: urls.length, ready: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "Failed to cache offline AI engines." };
    }
  }

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof window !== "undefined") {
    window.addEventListener("load", () => {
      const manifestLink = document.querySelector('link[rel="manifest"]');
      const swUrl = manifestLink ? new URL("sw.js", manifestLink.href).href : "/sw.js";
      navigator.serviceWorker.register(swUrl).catch((error) => {
        console.warn("Service worker registration failed:", error);
      });
    });
  }

  const api = {
    ENGINE_CACHE_NAME,
    ENGINE_URLS,
    checkOfflineEngines,
    cacheOfflineEngines,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VaibhavPWA = api;
})(typeof window !== "undefined" ? window : globalThis);
