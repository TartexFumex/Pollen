import { describe, expect, it } from 'vitest';
import { AutoCalibrator } from '../src/lib/autocalib';
import { minDashTop, roadBottom } from '../src/lib/dashboard';
import { estimateDistance, focalPx, type Detection } from '../src/lib/detector';

const W = 1280;
const H = 720;
const CALIB = { hfov: 65, height: 1.25, horizon: 0.45, lane: 0.5 };
const f = focalPx(W, CALIB.hfov);

describe('dashboard', () => {
  it('ignores nothing by default', () => {
    expect(roadBottom(H, 1)).toBe(H);
    expect(roadBottom(H, 0.75)).toBe(540);
  });

  it('keeps the road below the horizon visible', () => {
    expect(minDashTop(0.45)).toBeCloseTo(0.55, 6);
    expect(minDashTop(0.95)).toBe(0.9);
  });

  // Car at 6 m whose wheels are hidden: its box stops at the dashboard.
  const bottom = roadBottom(H, 0.65);
  const w = (f * 1.8) / 6;
  const hidden: Detection = { cls: 'car', x: W / 2 - w / 2, y: bottom - w * 0.6, w, h: w * 0.6, score: 0.9 };

  it('uses only the width when the dashboard hides the wheels', () => {
    expect(estimateDistance(hidden, W, H, CALIB)).toBeGreaterThan(6.5);
    expect(estimateDistance(hidden, W, H, CALIB, bottom)).toBeCloseTo(6, 6);
  });

  it('does not learn the phone height from hidden wheels', () => {
    expect(new AutoCalibrator().add(hidden, W, H, CALIB.horizon * H, 0)).toBe(true);
    expect(new AutoCalibrator().add(hidden, W, bottom, CALIB.horizon * H, 0)).toBe(false);
  });
});
