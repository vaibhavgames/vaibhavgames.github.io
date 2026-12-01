if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    const swUrl = manifestLink
      ? new URL('sw.js', manifestLink.href).href
      : '/sw.js';

    navigator.serviceWorker.register(swUrl).catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
