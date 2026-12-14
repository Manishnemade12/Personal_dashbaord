import { Platform } from 'react-native';

// The worker stores static application assets only; StudyFlow records stay in SQLite.
export function registerOfflineShell() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.serviceWorker || !window.isSecureContext) return;
  navigator.serviceWorker.register('./study-offline-worker.js').then(async (registration) => {
    const ready = await navigator.serviceWorker.ready;
    const precache = [];
    try {
      const manifest = await fetch(new URL('./offline-assets.json', registration.scope));
      if (manifest.ok && manifest.headers.get('content-type')?.includes('application/json')) {
        const files = await manifest.json();
        if (Array.isArray(files)) precache.push(...files.map((file) => new URL(file, registration.scope).href));
      }
    } catch (_) { /* An already-installed shell may be opening offline. */ }
    const sendAssets = () => {
      const worker = ready.active || registration.active;
      if (!worker) return;
      const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
      worker.postMessage({ type: 'CACHE_ASSETS', urls: [...new Set([...precache, ...urls])] });
    };
    sendAssets();
    // SQLite loads its worker and WASM asynchronously after startup.
    setTimeout(sendAssets, 5000);
    setTimeout(sendAssets, 15000);
  }).catch((error) => console.warn('[Offline shell]', error.message));
}
