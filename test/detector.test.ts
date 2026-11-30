import { describe, expect, it } from 'vitest';
import { estimateDistance, focalPx, hfovFromMeasure, pickLead, type Detection } from '../src/lib/detector';
import type { Calibration } from '../src/lib/types';

const W = 1280;
const H = 720;
const CALIB: Calibration = { hfov: 65, height: 1.25, horizon: 0.45, lane: 0.5 };

/** “Perfect” car at `dist` meters, centered in the lane, on the road. */
function carAt(dist: number, c: Calibration = CALIB, cls = 'car', width = 1.8): Detection {
  const f = focalPx(W, c.hfov);
  const w = (f * width) / dist;
  const h = w * 0.8;
  const bottom = c.horizon * H + (f * c.height) / dist;
  return { cls, x: W * c.lane - w / 2, y: bottom - h, w, h, score: 0.9 };
}

describe('focal length', () => {
  it('gives a focal length equal to half the width for a 90° field of view', () => {
    expect(focalPx(1000, 90)).toBeCloseTo(500, 6);
  });
});

describe('lead car selection', () => {
  it('keeps the car in our lane and ignores neighboring ones', () => {
    const ours = carAt(30);
    const left: Detection = { ...carAt(12), x: 40 };
    expect(pickLead([left, ours], W, H, CALIB.lane)).toBe(ours);
  });

  it('prefers the closest when two cars are in line', () => {
    const far = carAt(60);
    const near = carAt(20);
    expect(pickLead([far, near], W, H, CALIB.lane)).toBe(near);
  });

  it('ignores anything too high in the image (sign, bridge)', () => {
    const sign: Detection = { cls: 'truck', x: W / 2 - 100, y: 10, w: 200, h: 80, score: 0.8 };
    expect(pickLead([sign], W, H, CALIB.lane)).toBeNull();
    expect(pickLead([], W, H, CALIB.lane)).toBeNull();
  });
});

describe('distance estimation', () => {
  it.each([8, 15, 30, 60])('finds a car at %i m', (d) => {
    expect(estimateDistance(carAt(d), W, H, CALIB)).toBeCloseTo(d, 5);
  });

  it('accounts for a truck’s width', () => {
    expect(estimateDistance(carAt(25, CALIB, 'truck', 2.5), W, H, CALIB)).toBeCloseTo(25, 5);
  });

  it('relies on the ground when the car is cut off by the image edge', () => {
    const cut = { ...carAt(10), x: 0, w: 120 };
    const f = focalPx(W, CALIB.hfov);
    const byGround = (f * CALIB.height) / (cut.y + cut.h - CALIB.horizon * H);
    expect(estimateDistance(cut, W, H, CALIB)).toBeCloseTo(byGround, 6);
  });

  it('relies on width when the car touches the horizon', () => {
    const d = { ...carAt(40), y: CALIB.horizon * H - 50, h: 50 };
    const f = focalPx(W, CALIB.hfov);
    expect(estimateDistance(d, W, H, CALIB)).toBeCloseTo((f * 1.8) / d.w, 6);
  });
});

describe('calibration', () => {
  it('recovers the field of view from a car at a known distance', () => {
    for (const hfov of [50, 65, 80]) {
      const c = { ...CALIB, hfov };
      expect(hfovFromMeasure(carAt(10, c), W, 10)).toBeCloseTo(hfov, 6);
    }
  });
});
