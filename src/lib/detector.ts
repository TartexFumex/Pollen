/* Detects the vehicle ahead and estimates its distance.
   TensorFlow.js + COCO-SSD (lite_mobilenet_v2), loaded on demand (dynamic import)
   and cached by the service worker so it works offline. */
import type { Calibration } from './types';

export interface Detection {
  cls: string;
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  /** Seen only by its tail lights, at night: the width comes from their spacing, the wheels are not measured. */
  lights?: boolean;
}

export type DetectSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;

// Average real-world width of the vehicle's rear, in meters.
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
        /* fall back to CPU */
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

/** The vehicle in our lane: centered on the lane axis and the closest (the widest). */
export function pickLead(dets: Detection[], W: number, H: number, lane: number): Detection | null {
  const cx = lane * W;
  let best: Detection | null = null;
  let bestScore = -Infinity;
  for (const d of dets) {
    const off = Math.abs(d.x + d.w / 2 - cx) / W;
    const covers = d.x < cx && d.x + d.w > cx;
    if (!covers && off > 0.16) continue;
    if (d.y + d.h < H * 0.2) continue; // too high in the image: sign, bridge…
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

/** Two estimates: the vehicle's width in the image, and the position of its wheels below the horizon
 *  (with known phone height). They are combined when they agree.
 *  `bottom` is the lowest visible row of the road: the image edge, or the top of the dashboard. */
export function estimateDistance(d: Detection, W: number, H: number, c: Calibration, bottom = H): number {
  const f = focalPx(W, c.hfov);
  const cut = d.x < 2 || d.x + d.w > W - 2; // cut off by the edge: width unreliable
  const byWidth = (f * (WIDTHS[d.cls] ?? 1.8)) / d.w;
  if (d.lights) return byWidth;
  const below = d.y + d.h - c.horizon * H;
  const byGround = below > 4 ? (f * c.height) / below : null;
  // Wheels hidden: the ground estimate is too long. Both are if the side is cut off too: keep the shorter one.
  if (d.y + d.h > bottom - 2) return cut && byGround !== null ? Math.min(byWidth, byGround) : byWidth;
  if (byGround !== null) {
    if (cut) return byGround;
    const r = byGround / byWidth;
    if (r > 0.5 && r < 2) return 0.65 * byWidth + 0.35 * byGround;
  }
  return byWidth;
}

/** Calibration: a parked car at a known distance gives the horizontal field of view. */
export function hfovFromMeasure(d: Detection, W: number, knownDist: number): number {
  const f = (knownDist * d.w) / (WIDTHS[d.cls] ?? 1.8);
  return (2 * Math.atan(W / 2 / f) * 180) / Math.PI;
}
