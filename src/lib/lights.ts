/* Night vision: finds the vehicle ahead by its two red tail lights.
   In the dark the body of the car disappears and COCO-SSD often misses it, but the tail lights stay visible.
   Steps: is it night? → red blobs around the horizon → pairs that fit a car in our lane → confirmed over a few frames.
   Everything but NightVision is pure computation on RGBA pixels. */
import { focalPx, type Detection, type DetectSource } from './detector';
import type { Calibration } from './types';

/** Average distance between the centers of the two tail lights of a car, in meters. */
export const LIGHT_SPACING = 1.4;
/** Average height of tail lights above the road, in meters. */
export const LIGHT_HEIGHT = 0.85;

const CAR_WIDTH = 1.8;
const MIN_DIST = 3;
const MAX_DIST = 90;

/** RGBA pixels of a part of the image. `x`, `y`: position of its corner in the full image; `scale`: its pixels per image pixel. */
export interface Patch {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  x: number;
  y: number;
  scale: number;
}

export interface Blob {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
}

/** Two tail lights, in image pixels: centers of the left and right lights. */
export interface LightPair {
  xl: number;
  xr: number;
  y: number;
  score: number;
}

/** Road geometry of the frame. `slope`: slope of the horizon line when the phone is tilted. */
export interface View {
  W: number;
  H: number;
  calib: Calibration;
  slope: number;
  /** Lowest row (px) that shows the road: below is the dashboard and its red warning lights. */
  bottom?: number;
}

/* ---------- Day or night ---------- */

/** Median brightness (0–255) of RGBA pixels. The median ignores street lights and headlights. */
export function medianLuma(data: Uint8ClampedArray): number {
  const n = data.length >> 2;
  if (n === 0) return 255;
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) hist[(data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8]++;
  let seen = 0;
  for (let l = 0; l < 256; l++) {
    seen += hist[l];
    if (seen * 2 >= n) return l;
  }
  return 255;
}

/** Smoothed day/night switch, with two thresholds so it does not flicker at dusk. */
export class NightMeter {
  night = false;
  private luma: number | null = null;

  add(luma: number): boolean {
    this.luma = this.luma === null ? luma : this.luma + (luma - this.luma) * 0.25;
    this.night = this.luma < (this.night ? 90 : 70);
    return this.night;
  }
}

/* ---------- Red lights ---------- */

/** Median red level on an ellipse around a blob. */
function surround({ data, width, height }: Patch, cx: number, cy: number, rx: number, ry: number): number {
  const around: number[] = [];
  for (let a = 0; a < 16; a++) {
    const x = Math.round(cx + rx * Math.cos((a * Math.PI) / 8));
    const y = Math.round(cy + ry * Math.sin((a * Math.PI) / 8));
    if (x >= 0 && x < width && y >= 0 && y < height) around.push(data[(y * width + x) * 4]);
  }
  return around.sort((a, b) => a - b)[around.length >> 1] ?? 0;
}

/** Connected red areas. `minRed`: how much red must exceed green and blue; `minR`: how bright the red must be.
 *  A light bright enough to saturate the sensor is white in the middle: that core is included,
 *  but a blob needs a red rim to count. */
export function findRedBlobs(p: Patch, minRed: number, minR = 90): Blob[] {
  const { data, width, height } = p;
  const n = width * height;
  const mask = new Uint8Array(n); // 0 nothing, 1 saturated core, 2 red
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    const r = data[k];
    if (r < minR) continue;
    const g = data[k + 1];
    const b = data[k + 2];
    if (r - Math.max(g, b) >= minRed && g < r * 0.5) mask[i] = 2;
    else if (r >= 240 && g >= 140) mask[i] = 1;
  }
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (mask[s] !== 2) continue;
    let area = 0;
    let red = 0;
    let peak = 0;
    let sx = 0;
    let sy = 0;
    let x0 = width;
    let x1 = 0;
    let y0 = height;
    let y1 = 0;
    const visit = (i: number) => {
      if (!mask[i]) return;
      if (mask[i] === 2) red++;
      mask[i] = 0;
      stack.push(i);
    };
    visit(s);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      area++;
      peak = Math.max(peak, data[i * 4]);
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }
    // Reflections on the road or on bodywork are red too, but dimmer than a light.
    if (area < 3 || red < area * 0.25 || peak < 180) continue;
    // A light stands out: under orange street lamps, the road or a wall is just as bright all around.
    if (surround(p, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + 3, y1 - y0 + 3) > peak * 0.75) continue;
    blobs.push({
      x: p.x + (sx / area + 0.5) / p.scale,
      y: p.y + (sy / area + 0.5) / p.scale,
      w: (x1 - x0 + 1) / p.scale,
      h: (y1 - y0 + 1) / p.scale,
      area: area / (p.scale * p.scale),
    });
  }
  // A dark scene has few lights: with more than that, keep the biggest.
  return blobs.sort((a, b) => b.area - a.area).slice(0, 60);
}

/* ---------- Pairs ---------- */

const ratio = (a: number, b: number) => Math.min(a, b) / Math.max(a, b);

/** Pairs of blobs that fit the tail lights of a car in our lane: same height, same size,
 *  and at the distance given by their spacing, about 0.85 m above the road. */
export function pairLights(blobs: Blob[], v: View): LightPair[] {
  const { W, H, calib, slope } = v;
  const f = focalPx(W, calib.hfov);
  const lane = calib.lane * W;
  // Vertical position relative to the horizon.
  const below = (b: Blob) => b.y - calib.horizon * H - slope * (b.x - W / 2);
  // On a wet road, a traffic light has a reflection straight below it.
  const reflected = (b: Blob) => below(b) > 0 && blobs.some((a) => below(a) < 0 && Math.abs(a.x - b.x) < Math.max(a.w, b.w) / 2);
  const sorted = [...blobs].sort((a, b) => a.x - b.x);
  const found: LightPair[] = [];
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const l = sorted[i];
      const r = sorted[j];
      const dx = r.x - l.x;
      const dist = (f * LIGHT_SPACING) / dx;
      if (dist < MIN_DIST) break;
      if (dist > MAX_DIST) continue;
      const level = (b: Blob, ref: number) => Math.abs(below(b) - ref) <= dx * 0.07 + 1.5;
      if (!level(r, below(l))) continue;
      const size = ratio(l.area, r.area);
      if (size < 0.3 || ratio(l.h, r.h) < 0.4) continue;
      // A light is at least 15 cm wide, more with its glow: two dots far apart are two distant lights, not a car close by.
      if (Math.min(l.w, r.w) < dx * 0.1 || Math.min(l.h, r.h) < dx * 0.05) continue;
      if (Math.max(l.w, r.w) > dx * 0.9 || Math.max(l.h, r.h) > dx * 1.2) continue;

      if (reflected(l) && reflected(r)) continue;

      const mid = (below(l) + below(r)) / 2;
      const height = calib.height - (mid * dist) / f;
      const heightErr = Math.abs(height - LIGHT_HEIGHT) / (0.5 + dist * 0.026); // horizon known within ~1.5°
      if (heightErr > 1) continue;
      const side = Math.abs((((l.x + r.x) / 2 - lane) * dist) / f) / (1.3 + dist * 0.03); // bends
      if (side > 1) continue;

      const alike = (b: Blob) => level(b, mid) && ratio(b.area, (l.area + r.area) / 2) > 0.4;
      // A third light in the middle of the row: these are two cars side by side.
      if (sorted.some((b) => b.x > l.x + dx * 0.3 && b.x < r.x - dx * 0.3 && alike(b))) continue;
      // Cars with four round lights: another light just outside means this is not the outer pair.
      const inner = sorted.some((b) => {
        const out = Math.max(l.x - b.x, b.x - r.x);
        return out > 0 && out < dx * 0.6 && alike(b);
      });
      found.push({ xl: l.x, xr: r.x, y: (l.y + r.y) / 2, score: size + (1 - heightErr) + (1 - side) - (inner ? 1 : 0) });
    }
  }
  return keepBest(found);
}

/** A light belongs to one car only: when two pairs share a light, the best one wins. */
export function keepBest(pairs: LightPair[]): LightPair[] {
  const kept: LightPair[] = [];
  for (const p of [...pairs].sort((a, b) => b.score - a.score)) {
    const shares = kept.some((k) => {
      const near = 0.2 * Math.min(p.xr - p.xl, k.xr - k.xl);
      return [p.xl, p.xr].some((x) => Math.abs(x - k.xl) < near || Math.abs(x - k.xr) < near);
    });
    if (!shares) kept.push(p);
  }
  return kept;
}

/** Red levels, as [minRed, minR]. The first sees dim or distant lights, the others separate lights
 *  whose glows touch: a purer red, then only what saturates the sensor (lights of a car close by). */
const LEVELS = [[55, 90], [110, 90], [55, 245]] as const;

/** Tail light pairs in the patch. */
export function findLightPairs(p: Patch, v: View): LightPair[] {
  return keepBest(LEVELS.flatMap(([minRed, minR]) => pairLights(findRedBlobs(p, minRed, minR), v)));
}

/** Part of the image where the tail lights of a car in our lane can be. */
export function lightRegion({ W, H, calib, bottom = H }: View): { x: number; y: number; w: number; h: number } {
  const f = focalPx(W, calib.hfov);
  const cx = calib.lane * W;
  const cy = calib.horizon * H;
  const x = Math.max(0, Math.round(cx - 0.32 * f));
  const y = Math.max(0, Math.round(cy - 0.15 * f));
  return {
    x,
    y,
    w: Math.max(0, Math.min(W, Math.round(cx + 0.32 * f)) - x),
    h: Math.max(0, Math.min(bottom, Math.round(cy + 0.3 * f)) - y),
  };
}

/* ---------- Tracking ---------- */

/** How long a pair must be followed before it counts as a car, in ms. Fixed lights (traffic lights, signs)
 *  drift apart and leave the image as we drive by, all the faster when close; the car ahead stays put.
 *  Close cars are lit by our headlights, so COCO-SSD usually has them already. */
const confirmMs = (dist: number) => (dist < 15 ? 1200 : 600);

/** Keeps only the pairs that last: two unrelated red lights rarely stay aligned. */
export class LightTracker {
  private tracks: { pair: LightPair; hits: number; since: number; last: number }[] = [];

  add(pairs: LightPair[], f: number, now: number): LightPair[] {
    this.tracks = this.tracks.filter((t) => now - t.last < 1200);
    const free = new Set(this.tracks);
    const confirmed: LightPair[] = [];
    for (const pair of pairs) {
      const dx = pair.xr - pair.xl;
      const mid = (pair.xl + pair.xr) / 2;
      let track = [...free].find(({ pair: q }) => {
        const shift = Math.abs((q.xl + q.xr) / 2 - mid) + Math.abs(q.y - pair.y);
        return shift < dx * 0.5 + 4 && ratio(q.xr - q.xl, dx) > 0.75;
      });
      if (track) {
        free.delete(track);
        track.pair = pair;
        track.hits++;
        track.last = now;
      } else {
        track = { pair, hits: 1, since: now, last: now };
        this.tracks.push(track);
      }
      if (track.hits >= 3 && now - track.since >= confirmMs((f * LIGHT_SPACING) / dx)) confirmed.push(pair);
    }
    return confirmed;
  }
}

/* ---------- Merging with COCO-SSD ---------- */

/** The car around a pair of tail lights. */
export function carFromLights(p: LightPair): Detection {
  const dx = p.xr - p.xl;
  const w = (dx * CAR_WIDTH) / LIGHT_SPACING;
  const h = w * 0.8;
  const bottom = p.y + (dx * LIGHT_HEIGHT) / LIGHT_SPACING;
  return { cls: 'car', x: (p.xl + p.xr) / 2 - w / 2, y: bottom - h, w, h, score: 0.5, lights: true };
}

/** Night detections: the vehicles COCO-SSD sees, then the cars seen only by their lights. */
export function mergeNight(dets: Detection[], pairs: LightPair[]): Detection[] {
  const inside = (p: LightPair, d: Detection) => {
    const mid = (p.xl + p.xr) / 2;
    return mid > d.x && mid < d.x + d.w && p.y > d.y && p.y < d.y + d.h && p.xr - p.xl < d.w * 1.1;
  };
  const alone = pairs.filter((p) => !dets.some((d) => inside(p, d))).map(carFromLights);
  // A real car would hide what is behind it: if a smaller vehicle shows through, the two lights are unrelated.
  const hides = (c: Detection, d: Detection) => {
    const cx = d.x + d.w / 2;
    return d.w < c.w * 0.7 && cx > c.x && cx < c.x + c.w && d.y + d.h > c.y && d.y < c.y + c.h;
  };
  return [...dets, ...alone.filter((c) => !dets.some((d) => hides(c, d)))];
}

/* ---------- Reading the camera ---------- */

/** Reads the video: day or night, and at night the tail lights ahead. */
export class NightVision {
  private meter = new NightMeter();
  private tracker = new LightTracker();
  private ctx: CanvasRenderingContext2D | null = null;
  private meteredAt = -Infinity;

  get night(): boolean {
    return this.meter.night;
  }

  /** Updates day/night, twice a second at most. */
  measure(src: DetectSource, { W, H, calib }: View, now: number): boolean {
    if (now - this.meteredAt < 500) return this.night;
    this.meteredAt = now;
    // Above the horizon only: the road lit by our headlights and the dashboard do not count.
    const h = Math.round(H * Math.min(1, Math.max(0.2, calib.horizon)));
    const px = this.read(src, 0, 0, W, h, 48, 27);
    return px ? this.meter.add(medianLuma(px)) : this.night;
  }

  /** Tail light pairs in this frame, once followed for long enough. */
  look(src: DetectSource, v: View, now: number): LightPair[] {
    const { x, y, w, h } = lightRegion(v);
    if (w < 8 || h < 8) return [];
    const scale = Math.min(1, 640 / w);
    const width = Math.round(w * scale);
    const height = Math.round(h * scale);
    const data = this.read(src, x, y, w, h, width, height);
    const seen = data ? findLightPairs({ data, width, height, x, y, scale }, v) : [];
    return this.tracker.add(seen, focalPx(v.W, v.calib.hfov), now);
  }

  private read(src: DetectSource, x: number, y: number, w: number, h: number, width: number, height: number): Uint8ClampedArray | null {
    this.ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!this.ctx) return null;
    const c = this.ctx.canvas;
    if (c.width < width) c.width = width;
    if (c.height < height) c.height = height;
    this.ctx.drawImage(src, x, y, w, h, 0, 0, width, height);
    return this.ctx.getImageData(0, 0, width, height).data;
  }
}
