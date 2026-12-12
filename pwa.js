(function (root) {
  "use strict";

  const FALLBACK_CACHE = "vaibhav-games-v10";
  const ENGINE_URLS = [
    "arimaa/engines/sharp.js",
    "arimaa/engines/sharp.wasm",
    "chess/engines/stockfish-19-lite-single.js",
    "chess/engines/stockfish-19-lite-single.wasm",
    "draughts/engines/marcher.js",
    "draughts/engines/marcher.wasm",
    "draughts/engines/marcher-scalar.js",
    "draughts/engines/marcher-scalar.wasm",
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
      sw.postMessage(payload, [channel.port2]);
    });
  }

  async function getActiveSw() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      const reg = await navigator.serviceWorker.ready;
      return reg.active || navigator.serviceWorker.controller || null;
    } catch {
      return null;
    }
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
    const scope = getScopeUrl();
    const cache = await caches.open(FALLBACK_CACHE);
    let cachedCount = 0;
    for (const rel of ENGINE_URLS) {
      const match = await cache.match(new URL(rel, scope).href);
      if (match) cachedCount += 1;
    }
    return {
      ok: true,
      supported: true,
      cachedCount,
      totalCount: ENGINE_URLS.length,
      ready: cachedCount === ENGINE_URLS.length,
    };
  }

  async function cacheOfflineEngines(onProgress) {
    if ("serviceWorker" in navigator) {
      const progressListener = (event) => {
        const data = event.data || {};
        if (data.type === "ENGINE_CACHE_PROGRESS" && typeof onProgress === "function") {
          onProgress(data.cachedCount, data.totalCount);
        }
      };
      navigator.serviceWorker.addEventListener("message", progressListener);
      try {
        const sw = await getActiveSw();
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

    const scope = getScopeUrl();
    const cache = await caches.open(FALLBACK_CACHE);
    let cachedCount = 0;
    for (const rel of ENGINE_URLS) {
      const url = new URL(rel, scope).href;
      const existing = await cache.match(url);
      if (!existing) {
        const resp = await fetch(url);
        if (!resp.ok) {
          return { ok: false, error: `Failed to download ${rel} (${resp.status}).` };
        }
        await cache.put(url, resp.clone());
      }
      cachedCount += 1;
      if (typeof onProgress === "function") {
        onProgress(cachedCount, ENGINE_URLS.length);
      }
    }
    return { ok: true, cachedCount, totalCount: ENGINE_URLS.length, ready: true };
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      const manifestLink = document.querySelector('link[rel="manifest"]');
      const swUrl = manifestLink ? new URL("sw.js", manifestLink.href).href : "/sw.js";
      navigator.serviceWorker.register(swUrl).catch((error) => {
        console.warn("Service worker registration failed:", error);
      });
    });
  }

  root.VaibhavPWA = {
    checkOfflineEngines,
    cacheOfflineEngines,
  };
})(typeof window !== "undefined" ? window : globalThis);
