import { describe, expect, it } from 'vitest';
import { AutoCalibrator, CAR_WIDTH, blendLearned } from '../src/lib/autocalib';
import type { Detection } from '../src/lib/detector';

const W = 720;
const H = 1280;
/** Focal length (px) for a 45° horizontal field of view. */
const F = W / 2 / Math.tan((45 / 2) * (Math.PI / 180));

/** Reproducible pseudo-random generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Scene {
  height: number;
  horizon: number;
  lane: number;
  seed: number;
  /** Fixed distance (m); otherwise drawn between 8 and 60 m. */
  distance?: number;
}

/** Followed car, seen from behind, on the road at distance Z. */
function makeCar(s: Scene, r: () => number): Detection {
  const Z = s.distance ?? 8 + r() * 52;
  const L = 1.7 + r() * 0.2;
  const w = ((F * L) / Z) * (1 + (r() * 2 - 1) * 0.03);
  const hBox = 0.8 * ((F * L) / Z) * (1 + (r() * 2 - 1) * 0.03);
  const bottom = s.horizon + (F * s.height) / Z + (r() * 2 - 1) * 2;
  const cx = s.lane * W + (r() * 2 - 1) * 8;
  return { cls: 'car', x: cx - w / 2, y: bottom - hBox, w, h: hBox, score: 0.8 };
}

function run(s: Scene, n: number) {
  const r = rng(s.seed);
  const cal = new AutoCalibrator();
  let accepted = 0;
  for (let i = 0; i < n; i++) {
    if (cal.add(makeCar(s, r), W, H, s.horizon, i * 200)) accepted++;
  }
  return { cal, accepted };
}

/** A valid car, 20 m away, centered. */
function car(over: Partial<Detection> = {}): Detection {
  const w = (F * 1.8) / 20;
  const below = (F * 1.3) / 20;
  return { cls: 'car', x: W / 2 - w / 2, y: 600 + below - 0.8 * w, w, h: 0.8 * w, score: 0.9, ...over };
}

describe('AutoCalibrator — synthetic data', () => {
  for (const height of [1.15, 1.45]) {
    for (const horizon of [560, 700]) {
      it(`recovers a ${height} m height (horizon at ${horizon} px) and the lane in ~150 samples`, () => {
        const scene: Scene = { height, horizon, lane: 0.52, seed: Math.round(height * 1000 + horizon) };
        const { cal, accepted } = run(scene, 150);
        expect(accepted).toBeGreaterThan(130);
        const res = cal.result;
        expect(res.samples).toBe(accepted);
        expect(res.converged).toBe(true);
        expect(res.progress).toBe(1);
        expect(Math.abs(res.height! - height) / height).toBeLessThan(0.05);
        expect(Math.abs(res.lane! - 0.52)).toBeLessThan(0.02);
      });
    }
  }

  it('stays accurate across several seeds', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed }, 150);
      const res = cal.result;
      expect(res.converged).toBe(true);
      expect(Math.abs(res.height! - 1.3) / 1.3).toBeLessThan(0.05);
      expect(Math.abs(res.lane! - 0.52)).toBeLessThan(0.02);
    }
  });

  it('does not converge if all cars are at the same distance', () => {
    const { cal, accepted } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 7, distance: 20 }, 200);
    expect(accepted).toBe(200);
    const res = cal.result;
    expect(res.converged).toBe(false);
    expect(res.progress).toBeLessThan(1);
    // The height is still estimated, but learning is not validated.
    expect(res.height).not.toBeNull();
  });

  it('does not converge before the minimum number of samples', () => {
    const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 3 }, 40);
    const res = cal.result;
    expect(res.converged).toBe(false);
    expect(res.progress).toBeGreaterThan(0);
    expect(res.progress).toBeLessThan(1);
  });

  it('keeps a sliding window of at most 800 samples', () => {
    const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 11 }, 900);
    expect(cal.result.samples).toBeLessThanOrEqual(800);
  });
});

describe('AutoCalibrator — detection filtering', () => {
  it('accepts a normal car and derives h = below / w · 1.8', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add(d, W, H, 600, 0)).toBe(true);
    for (let i = 1; i < 10; i++) cal.add(d, W, H, 600, i * 200);
    const res = cal.result;
    expect(res.samples).toBe(10);
    expect(res.height).toBeCloseTo(((d.y + d.h - 600) / d.w) * CAR_WIDTH, 9);
    expect(res.height).toBeCloseTo(1.3, 9);
    expect(res.lane).toBeCloseTo(0.5, 9);
  });

  it('rejects trucks, buses and motorcycles', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car({ cls: 'truck' }), W, H, 600, 0)).toBe(false);
    expect(cal.add(car({ cls: 'bus' }), W, H, 600, 1000)).toBe(false);
    expect(cal.add(car({ cls: 'motorcycle' }), W, H, 600, 2000)).toBe(false);
    expect(cal.result.samples).toBe(0);
  });

  it('rejects cars cut off by the image edge', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add({ ...d, x: 0 }, W, H, 600, 0)).toBe(false);
    expect(cal.add({ ...d, x: W - d.w }, W, H, 600, 1000)).toBe(false);
    expect(cal.add({ ...d, y: H - d.h }, W, H, H - 400, 2000)).toBe(false);
  });

  it('rejects cars too small (too far) or too large (too close)', () => {
    const cal = new AutoCalibrator();
    const tiny = 0.03 * W;
    expect(cal.add(car({ w: tiny, h: 0.8 * tiny, x: 300, y: 620 }), W, H, 600, 0)).toBe(false);
    const huge = 0.6 * W;
    expect(cal.add(car({ w: huge, h: 0.8 * huge, x: 100, y: 700 }), W, H, 300, 1000)).toBe(false);
  });

  it('rejects a box without the proportions of a car seen from behind', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add({ ...d, h: 0.3 * d.w, y: d.y + d.h - 0.3 * d.w }, W, H, 600, 0)).toBe(false);
    expect(cal.add({ ...d, h: 1.5 * d.w, y: d.y + d.h - 1.5 * d.w }, W, H, 600, 1000)).toBe(false);
  });

  it('rejects a car above the horizon or an implausible height', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add(d, W, H, d.y + d.h + 10, 0)).toBe(false); // bottom of the car above the horizon
    expect(cal.add(d, W, H, d.y + d.h - 0.2 * d.w, 1000)).toBe(false); // h ≈ 0.36 m
    expect(cal.add(d, W, H, d.y + d.h - 1.5 * d.w, 2000)).toBe(false); // h ≈ 2.7 m
  });

  it('rejects samples too close together (under 150 ms)', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car(), W, H, 600, 1000)).toBe(true);
    expect(cal.add(car(), W, H, 600, 1100)).toBe(false);
    expect(cal.add(car(), W, H, 600, 1149)).toBe(false);
    expect(cal.add(car(), W, H, 600, 1150)).toBe(true);
    expect(cal.result.samples).toBe(2);
  });

  it('a rejected detection does not delay the next sample', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car(), W, H, 600, 0)).toBe(true);
    expect(cal.add(car({ cls: 'truck' }), W, H, 600, 200)).toBe(false);
    expect(cal.add(car(), W, H, 600, 250)).toBe(true);
  });

  it('before 10 samples, neither height nor lane', () => {
    const cal = new AutoCalibrator();
    expect(cal.result).toEqual({ height: null, lane: null, progress: 0, converged: false, samples: 0 });
    for (let i = 0; i < 9; i++) cal.add(car(), W, H, 600, i * 200);
    const res = cal.result;
    expect(res.samples).toBe(9);
    expect(res.height).toBeNull();
    expect(res.lane).toBeNull();
    expect(res.converged).toBe(false);
    cal.add(car(), W, H, 600, 9 * 200);
    expect(cal.result.height).not.toBeNull();
  });
});

describe('blendLearned', () => {
  it('with no known value, takes the new one', () => {
    expect(blendLearned(null, 5, 1.4, 1)).toBe(1.4);
    expect(blendLearned(1.2, 0, 1.4, 1)).toBe(1.4);
  });

  it('computes a weighted average', () => {
    expect(blendLearned(1.2, 3, 1.6, 1)).toBeCloseTo(1.3, 12);
    expect(blendLearned(1.2, 1, 1.6, 1)).toBeCloseTo(1.4, 12);
    expect(blendLearned(1.2, 1, 1.6, 3)).toBeCloseTo(1.5, 12);
  });

  it('stays between the two values', () => {
    const v = blendLearned(1.1, 7, 1.5, 2);
    expect(v).toBeGreaterThan(1.1);
    expect(v).toBeLessThan(1.5);
  });
});
