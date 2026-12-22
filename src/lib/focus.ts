/* Keeps the camera focused on the road instead of the dashboard.
   What the browser allows varies a lot, so there are three levels:
   1. manual focus (Chrome on Android, phone permitting): the lens is locked far away;
   2. otherwise, autofocus aimed at a point on the road;
   3. otherwise (iPhone, some Android phones), nothing can be set.
   A lock is only kept if the road is at least about as sharp as with autofocus: phones do not all
   interpret `focusDistance` the same way, so the image is the only reliable check. */

export type FocusState = 'pending' | 'locked' | 'aimed' | 'unsupported';

/** Focus members of the Image Capture spec, missing from TypeScript's DOM types. */
interface FocusSet {
  zoom?: number;
  pointsOfInterest?: { x: number; y: number }[];
  focusMode?: string;
  focusDistance?: number;
}

interface FocusCaps {
  zoom?: { min: number; max: number };
  focusMode?: string[];
  focusDistance?: { min?: number; max?: number };
}

export interface FocusTrack {
  readyState: string;
  getCapabilities?(): unknown;
  getSettings(): unknown;
  applyConstraints(c: MediaTrackConstraints): Promise<void>;
}

/** Beyond this distance (m), everything on the road is sharp with a phone lens. */
const FAR = 10;
/** Fallback for phones that read the value as diopters (1 / distance): 0.1 is then 10 m. */
const FAR_DIOPTERS = 0.1;
/** A locked lens must keep at least this share of the autofocus sharpness. */
const KEEP = 0.85;
/** Below this sharpness the image has too little detail (night, blank wall) to judge. */
const MIN_DETAIL = 0.03;
const SETTLE_MS = 600;
const RETRY_MS = [15_000, 30_000, 60_000, 120_000, 240_000];

/** Values of `focusDistance` to try, in order, within the range announced by the phone. */
export function farCandidates(range: { min?: number; max?: number } | undefined): number[] {
  if (!range) return [];
  const min = range.min ?? 0;
  const max = range.max ?? Infinity;
  if (!(max > min)) return []; // fixed-focus lens
  const clamp = (x: number) => Math.min(max, Math.max(min, x));
  return [...new Set([clamp(FAR), clamp(FAR_DIOPTERS)])].filter((x) => x > 0);
}

/** Sharpness of an RGBA image: average Laplacian, relative to brightness. */
export function sharpness(data: Uint8ClampedArray, w: number, h: number): number {
  const lum = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < lum.length; i++) {
    lum[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    sum += lum[i];
  }
  let lap = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      lap += Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]);
    }
  }
  const n = Math.max(1, (w - 2) * (h - 2));
  return lap / n / Math.max(8, sum / lum.length);
}

/** Point to focus on: the road near the horizon, always above the dashboard. */
export function roadPoint(horizon: number, dashTop: number): { x: number; y: number } {
  return { x: 0.5, y: Math.max(0.2, Math.min(0.6, horizon, dashTop - 0.1)) };
}

/** Measures the sharpness of the road in the video, at full resolution (scaling down would hide the blur). */
export function roadSharpness(video: HTMLVideoElement, point: () => { x: number; y: number }): () => number | null {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return () => {
    const W = video.videoWidth;
    const H = video.videoHeight;
    if (!ctx || !W || !H || video.readyState < 2) return null;
    const w = Math.min(320, W);
    const h = Math.min(200, Math.round(H / 5));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const p = point();
    const y = Math.max(0, Math.min(H - h, p.y * H - h / 2));
    ctx.drawImage(video, (W - w) / 2, y, w, h, 0, 0, w, h);
    return sharpness(ctx.getImageData(0, 0, w, h).data, w, h);
  };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface FocusOptions {
  track: FocusTrack;
  point: () => { x: number; y: number };
  /** Current sharpness of the road, or null if there is no image. */
  measure: () => number | null;
  onState?: (s: FocusState) => void;
  /** True when a new attempt must wait (a car is being followed). */
  busy?: () => boolean;
}

export class FocusKeeper {
  state: FocusState = 'pending';
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  private caps: FocusCaps = {};
  private o: FocusOptions;

  constructor(o: FocusOptions) {
    this.o = o;
  }

  async start(): Promise<void> {
    try {
      this.caps = (this.o.track.getCapabilities?.() ?? {}) as FocusCaps;
    } catch {
      this.caps = {};
    }
    const aimed = await this.auto();
    if (this.stopped) return;
    const modes = this.caps.focusMode ?? [];
    if (!modes.includes('manual') || farCandidates(this.caps.focusDistance).length === 0) {
      this.set(aimed ? 'aimed' : 'unsupported');
      return;
    }
    await this.attempt(aimed);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private set(s: FocusState): void {
    if (this.stopped || s === this.state) return;
    this.state = s;
    this.o.onState?.(s);
  }

  private async apply(set: FocusSet): Promise<boolean> {
    if (this.stopped || this.o.track.readyState !== 'live') return false;
    // Each call replaces the previous constraints: repeat the 1× zoom set when the camera was opened.
    const z = this.caps.zoom;
    const full: FocusSet = z && z.min <= 1 && z.max >= 1 ? { zoom: 1, ...set } : set;
    try {
      await this.o.track.applyConstraints({ advanced: [full as MediaTrackConstraintSet] });
      return true;
    } catch {
      return false;
    }
  }

  private aim(): FocusSet {
    const supported = navigator.mediaDevices?.getSupportedConstraints?.() as { pointsOfInterest?: boolean } | undefined;
    return supported?.pointsOfInterest ? { pointsOfInterest: [this.o.point()] } : {};
  }

  /** Continuous autofocus, aimed at the road if possible. Returns true if it could be aimed. */
  private async auto(): Promise<boolean> {
    const aim = this.aim();
    const mode: FocusSet = this.caps.focusMode?.includes('continuous') ? { focusMode: 'continuous' } : {};
    if (!aim.pointsOfInterest && !mode.focusMode) return false;
    const ok = await this.apply({ ...aim, ...mode });
    // Without any focus mode, the point only drives the exposure.
    return ok && !!aim.pointsOfInterest && !!mode.focusMode;
  }

  /** Median of a few measurements, once the lens has settled. */
  private async settle(): Promise<number | null> {
    await sleep(SETTLE_MS);
    const xs: number[] = [];
    for (let i = 0; i < 3 && !this.stopped; i++) {
      const s = this.o.measure();
      if (s !== null) xs.push(s);
      await sleep(60);
    }
    return xs.length ? xs.sort((a, b) => a - b)[xs.length >> 1] : null;
  }

  private async attempt(aimed: boolean): Promise<void> {
    const ref = await this.settle();
    if (ref !== null) {
      for (const focusDistance of farCandidates(this.caps.focusDistance)) {
        if (this.stopped) return;
        if (!(await this.apply({ ...this.aim(), focusMode: 'manual', focusDistance }))) continue;
        // Constraints a phone can't meet are ignored without an error.
        if ((this.o.track.getSettings() as FocusSet).focusMode !== 'manual') continue;
        const s = await this.settle();
        if (s !== null && s >= MIN_DETAIL && s >= ref * KEEP) {
          this.set('locked');
          return;
        }
      }
      await this.auto();
    }
    this.set(aimed ? 'aimed' : 'unsupported');
    this.retry(aimed);
  }

  /** The scene may not allow a decision yet (garage, wall, darkness): try again later. */
  private retry(aimed: boolean): void {
    if (this.stopped || this.tries >= RETRY_MS.length) return;
    const run = () => {
      if (this.stopped) return;
      if (this.o.busy?.()) this.timer = setTimeout(run, 5000);
      else void this.attempt(aimed);
    };
    this.timer = setTimeout(run, RETRY_MS[this.tries++]);
  }
}
