/* Offline mode: service worker registration and detection model prefetch. */
import { registerSW } from 'virtual:pwa-register';

const MODEL_URL = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json';
const MODEL_CACHE = 'pollen-modele';

/** True if the detection model is already in the phone's cache. */
export async function modelCached(): Promise<boolean> {
  try {
    if (!('caches' in window)) return false;
    const cache = await caches.open(MODEL_CACHE);
    return !!(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

/** Downloads the model (model.json + weights) so the service worker caches it on the first visit. */
async function prefetchModel(): Promise<void> {
  const res = await fetch(MODEL_URL);
  const json = (await res.json()) as { weightsManifest?: { paths: string[] }[] };
  const paths = (json.weightsManifest ?? []).flatMap((g) => g.paths);
  await Promise.all(paths.map((p) => fetch(new URL(p, MODEL_URL).href).then((r) => r.arrayBuffer())));
}

export function setupOffline(onReady: (ready: boolean) => void): void {
  if (!('serviceWorker' in navigator)) {
    onReady(false);
    return;
  }
  const check = async () => onReady(await modelCached());
  registerSW({
    immediate: true,
    onOfflineReady: () => void check(),
    onRegisteredSW: async () => {
      await navigator.serviceWorker.ready;
      if (!(await modelCached())) {
        try {
          await prefetchModel();
        } catch {
          /* no network: retry on next launch */
        }
      }
      void check();
    },
  });
  void check();
}
