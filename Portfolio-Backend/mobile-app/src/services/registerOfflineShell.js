import { Platform } from 'react-native';

// The worker stores static application assets only; StudyFlow records stay in SQLite.
export function registerOfflineShell() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.serviceWorker || !window.isSecureContext) return;
  navigator.serviceWorker.register('./study-offline-worker.js').then(async (registration) => {
    const ready = await navigator.serviceWorker.ready;
    const sendAssets = () => {
      const worker = ready.active || registration.active;
      if (!worker) return;
      const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
      worker.postMessage({ type: 'CACHE_ASSETS', urls });
    };
    sendAssets();
    // SQLite loads its worker and WASM asynchronously after startup.
    setTimeout(sendAssets, 5000);
    setTimeout(sendAssets, 15000);
  }).catch((error) => console.warn('[Offline shell]', error.message));
}
