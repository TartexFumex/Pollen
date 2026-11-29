/* Détection du véhicule de devant et estimation de la distance.
   TensorFlow.js + COCO-SSD (lite_mobilenet_v2), chargés à la demande (import dynamique)
   et mis en cache par le service worker pour fonctionner hors ligne. */
import type { Calibration } from './types';

export interface Detection {
  cls: string;
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

export type DetectSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;

// Largeur réelle moyenne de l'arrière du véhicule, en mètres.
export const WIDTHS: Record<string, number> = { car: 1.8, truck: 2.5, bus: 2.55, motorcycle: 0.8 };

interface CocoModel {
  detect(src: DetectSource, max?: number, minScore?: number): Promise<{ bbox: [number, number, number, number]; class: string; score: number }[]>;
}

let model: CocoModel | null = null;
let loading: Promise<CocoModel> | null = null;

export async function loadDetector(): Promise<void> {
  if (model) return;
  if (!loading) {
    loading = (async () => {
      const tf = await import('@tensorflow/tfjs');
      try {
        await tf.setBackend('webgl');
      } catch {
        /* repli CPU */
      }
      await tf.ready();
      const coco = await import('@tensorflow-models/coco-ssd');
      return (await coco.load({ base: 'lite_mobilenet_v2' })) as unknown as CocoModel;
    })();
  }
  try {
    model = await loading;
  } catch (e) {
    loading = null;
    throw e;
  }
}

export const detectorReady = () => model !== null;

export async function detect(source: DetectSource): Promise<Detection[]> {
  if (!model) return [];
  const preds = await model.detect(source, 12, 0.4);
  return preds
    .filter((p) => WIDTHS[p.class])
    .map((p) => ({ cls: p.class, x: p.bbox[0], y: p.bbox[1], w: p.bbox[2], h: p.bbox[3], score: p.score }));
}

/** Le véhicule dans notre voie : centré sur l'axe de la voie et le plus proche (le plus large). */
export function pickLead(dets: Detection[], W: number, H: number, lane: number): Detection | null {
  const cx = lane * W;
  let best: Detection | null = null;
  let bestScore = -Infinity;
  for (const d of dets) {
    const off = Math.abs(d.x + d.w / 2 - cx) / W;
    const covers = d.x < cx && d.x + d.w > cx;
    if (!covers && off > 0.16) continue;
    if (d.y + d.h < H * 0.2) continue; // trop haut dans l'image : panneau, pont…
    const s = (d.w / W) * (1.2 - off * 2) + d.score * 0.05;
    if (s > bestScore) {
      bestScore = s;
      best = d;
    }
  }
  return best;
}

export function focalPx(W: number, hfovDeg: number): number {
  return W / 2 / Math.tan((hfovDeg * Math.PI) / 360);
}

/** Deux estimations : la largeur du véhicule à l'image, et la position de ses roues sous l'horizon
 *  (hauteur du téléphone connue). On les combine quand elles sont cohérentes. */
export function estimateDistance(d: Detection, W: number, H: number, c: Calibration): number {
  const f = focalPx(W, c.hfov);
  const cut = d.x < 2 || d.x + d.w > W - 2; // coupé par le bord : largeur peu fiable
  const byWidth = (f * (WIDTHS[d.cls] ?? 1.8)) / d.w;
  const below = d.y + d.h - c.horizon * H;
  const byGround = below > 4 ? (f * c.height) / below : null;
  if (byGround !== null) {
    if (cut) return byGround;
    const r = byGround / byWidth;
    if (r > 0.5 && r < 2) return 0.65 * byWidth + 0.35 * byGround;
  }
  return byWidth;
}

/** Calibrage : une voiture garée à distance connue donne l'angle de champ horizontal. */
export function hfovFromMeasure(d: Detection, W: number, knownDist: number): number {
  const f = (knownDist * d.w) / (WIDTHS[d.cls] ?? 1.8);
  return (2 * Math.atan(W / 2 / f) * 180) / Math.PI;
}
