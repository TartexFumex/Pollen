/* Auto-calibration while driving.
   For a car on the road at distance Z, seen through focal length f:
     width in image      w     = f · L / Z        (L ≈ 1.8 m)
     gap below horizon   below = f · h / Z        (h = phone height)
   so below / w = h / L: focal length and distance cancel out. Each car followed gives
   one measurement of h; the median of hundreds of measurements smooths out width differences between models. */
import type { Detection } from './detector';

export const CAR_WIDTH = 1.8;

export interface LearnedCalib {
  height: number | null;
  lane: number | null;
  /** 0 → 1: learning progress. */
  progress: number;
  converged: boolean;
  samples: number;
}

interface Sample {
  h: number;
  cx: number;
  w: number;
}

const MIN_SAMPLES = 80;
const MAX_SAMPLES = 800;
const MIN_GAP_MS = 150;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}

export class AutoCalibrator {
  private samples: Sample[] = [];
  private lastT = -Infinity;

  /**
   * Adds the car ahead. `horizonY` is the horizon (px) at the car's x coordinate,
   * given by the tilt sensors. `H` is the lowest visible row of the road (image edge or dashboard). Only call while driving (at least 20 km/h).
   */
  add(d: Detection, W: number, H: number, horizonY: number, t: number): boolean {
    if (d.cls !== 'car') return false;
    if (t - this.lastT < MIN_GAP_MS) return false;
    const rel = d.w / W;
    if (rel < 0.035 || rel > 0.55) return false; // too far (imprecise) or too close
    if (d.x < 2 || d.x + d.w > W - 2 || d.y + d.h > H - 2) return false; // cut off by the edge
    const ratio = d.h / d.w;
    if (ratio < 0.45 || ratio > 1.25) return false; // not seen from behind
    const below = d.y + d.h - horizonY;
    if (below < 3) return false;
    const h = (below / d.w) * CAR_WIDTH;
    if (h < 0.6 || h > 2.2) return false; // outlier (vehicle on a bridge, wrong horizon…)
    this.lastT = t;
    this.samples.push({ h, cx: (d.x + d.w / 2) / W, w: d.w });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    return true;
  }

  get result(): LearnedCalib {
    const n = this.samples.length;
    if (n < 10) return { height: null, lane: null, progress: n / MIN_SAMPLES, converged: false, samples: n };
    const hs = this.samples.map((s) => s.h);
    const hMed = median(hs);
    const mad = median(hs.map((x) => Math.abs(x - hMed)));
    const ws = this.samples.map((s) => s.w);
    const spread = quantile(ws, 0.9) / Math.max(1, quantile(ws, 0.1));
    // Requires cars at several distances and consistent measurements.
    const converged = n >= MIN_SAMPLES && mad / hMed < 0.12 && spread >= 1.5;
    const progress = converged ? 1 : Math.min(0.95, (n / MIN_SAMPLES) * 0.7 + Math.min(1, (spread - 1) / 0.5) * 0.3);
    return {
      height: hMed,
      lane: median(this.samples.map((s) => s.cx)),
      progress,
      converged,
      samples: n,
    };
  }
}

/** Merges what was learned on a trip with the already known value (weighted average). */
export function blendLearned(prev: number | null, prevWeight: number, next: number, nextWeight: number): number {
  if (prev === null || prevWeight <= 0) return next;
  return (prev * prevWeight + next * nextWeight) / (prevWeight + nextWeight);
}
