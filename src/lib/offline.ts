/* Mode hors ligne : enregistrement du service worker et préchargement du modèle de détection. */
import { registerSW } from 'virtual:pwa-register';

const MODEL_URL = 'https://storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json';
const MODEL_CACHE = 'pollen-modele';

/** Vrai si le modèle de détection est déjà dans le cache du téléphone. */
export async function modelCached(): Promise<boolean> {
  try {
    if (!('caches' in window)) return false;
    const cache = await caches.open(MODEL_CACHE);
    return !!(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

/** Télécharge le modèle (model.json + poids) pour que le service worker le mette en cache dès la 1re visite. */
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
          /* pas de réseau : on réessaiera à la prochaine ouverture */
        }
      }
      void check();
    },
  });
  void check();
}
