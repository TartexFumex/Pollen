import { describe, expect, it } from 'vitest';
import { estimateDistance, focalPx, pickLead, type Detection } from '../src/lib/detector';
import { carFromLights, findLightPairs, lightRegion, LightTracker, medianLuma, mergeNight, NightMeter, type LightPair, type Patch, type View } from '../src/lib/lights';

const W = 1280;
const H = 720;
const VIEW: View = { W, H, calib: { hfov: 69, height: 1.25, horizon: 0.45, lane: 0.5 }, slope: 0 };
const F = focalPx(W, 69);
type Rgb = [number, number, number];
const RED: Rgb = [255, 40, 30];

/** Light at X m to the side, Y m above the road, Z m ahead. */
interface Light {
  X: number;
  Y: number;
  Z: number;
  color?: Rgb;
}

/** Night image around the horizon: glowing lights, saturated (white) in the middle. */
function night(lights: Light[], v: View = VIEW, background: Rgb = [8, 8, 12]): Patch {
  const r = lightRegion(v);
  const data = new Uint8ClampedArray(r.w * r.h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...background, 255], i);
  for (const { X, Y, Z, color = RED } of lights) {
    const px = W / 2 + (F * X) / Z;
    const cx = px - r.x;
    const cy = v.calib.horizon * H + v.slope * (px - W / 2) + (F * (v.calib.height - Y)) / Z - r.y;
    const R = Math.max(2, (F * 0.15) / Z);
    for (let y = Math.floor(cy - R); y <= cy + R; y++) {
      for (let x = Math.floor(cx - R); x <= cx + R; x++) {
        const d = Math.hypot(x - cx, y - cy) / R;
        if (d > 1 || x < 0 || y < 0 || x >= r.w || y >= r.h) continue;
        data.set(d < 0.5 ? [255, 250, 245] : color, (y * r.w + x) * 4);
      }
    }
  }
  return { data, width: r.w, height: r.h, x: r.x, y: r.y, scale: 1 };
}

const car = (Z: number, X = 0): Light[] => [{ X: X - 0.7, Y: 0.85, Z }, { X: X + 0.7, Y: 0.85, Z }];

/** Distance of the car ahead found by its lights, or null. */
function distance(p: Patch, v: View = VIEW): number | null {
  const lead = pickLead(findLightPairs(p, v).map(carFromLights), W, H, 0.5);
  return lead && estimateDistance(lead, W, H, v.calib);
}

describe('day or night', () => {
  it('a few bright lights do not make a dark scene bright', () => {
    const data = new Uint8ClampedArray(400).fill(10);
    data.fill(255, 0, 80);
    expect(medianLuma(data)).toBe(10);
  });

  it('switches at night without flickering at dusk', () => {
    const m = new NightMeter();
    expect(m.add(140)).toBe(false);
    for (let i = 0; i < 20; i++) m.add(80);
    expect(m.night).toBe(false);
    for (let i = 0; i < 20; i++) m.add(40);
    expect(m.night).toBe(true);
    for (let i = 0; i < 20; i++) m.add(80);
    expect(m.night).toBe(true);
    for (let i = 0; i < 20; i++) m.add(120);
    expect(m.night).toBe(false);
  });
});

describe('tail lights', () => {
  it.each([6, 12, 25, 40, 60])('finds a car at %i m', (d) => {
    const found = distance(night(car(d)));
    expect(found).not.toBeNull();
    expect(Math.abs(found! - d) / d).toBeLessThan(0.08);
  });

  it('is not fooled by the car in the next lane', () => {
    expect(distance(night([...car(30), ...car(30, 3.5)]))).toBeCloseTo(30, -0.5);
    expect(distance(night(car(15, 3.5)))).toBeNull();
  });

  it('does not pair the lights of two cars side by side', () => {
    // Left light of our car hidden: right light + both lights of the next car.
    const [, right] = car(60);
    expect(distance(night([right, ...car(60, 3.5)]))).not.toBeCloseTo(20, -1);
  });

  it('follows the horizon of a tilted phone', () => {
    const v = { ...VIEW, slope: 0.15 };
    expect(distance(night(car(20), v), v)).toBeCloseTo(20, -0.5);
  });

  it('ignores headlights, orange street lamps and red traffic lights', () => {
    expect(distance(night(car(20).map((l) => ({ ...l, color: [250, 245, 235] as Rgb }))))).toBeNull();
    expect(distance(night(car(20).map((l) => ({ ...l, color: [255, 170, 70] as Rgb }))))).toBeNull();
    expect(distance(night(car(20).map((l) => ({ ...l, Y: 4 }))))).toBeNull();
  });

  it('ignores the reflections of traffic lights on a wet road', () => {
    const signals = car(20).map((l) => ({ ...l, Y: 2.5 }));
    expect(distance(night([...car(20), ...signals]))).toBeNull();
  });

  it('does not look at the dashboard', () => {
    const r = lightRegion({ ...VIEW, bottom: 400 });
    expect(r.y + r.h).toBe(400);
  });

  it('ignores red spots that do not stand out from a red scene', () => {
    expect(distance(night(car(20), VIEW, [230, 180, 60]))).toBeNull();
  });
});

describe('following a pair', () => {
  const at = (dist: number): LightPair => ({ xl: 640 - (F * 0.7) / dist, xr: 640 + (F * 0.7) / dist, y: 340, score: 2 });

  it('confirms the car ahead after a moment, sooner when it is far', () => {
    const seenAt = (dist: number) => {
      const t = new LightTracker();
      for (let now = 0; now < 5000; now += 100) if (t.add([at(dist)], F, now).length) return now;
      return null;
    };
    expect(seenAt(40)).toBe(600);
    expect(seenAt(10)).toBe(1200);
  });

  it('never confirms lights that jump around', () => {
    const t = new LightTracker();
    for (let i = 0; i < 30; i++) expect(t.add([at(i % 2 ? 40 : 15)].filter(() => i % 15 < 5), F, i * 100)).toEqual([]);
  });
});

describe('merging with the vehicle detector', () => {
  const pair: LightPair = { xl: 600, xr: 680, y: 340, score: 2 };

  it('adds a car seen only by its lights', () => {
    expect(mergeNight([], [pair])).toEqual([carFromLights(pair)]);
  });

  it('keeps the detected vehicle when both see it', () => {
    const truck: Detection = { cls: 'truck', x: 580, y: 250, w: 120, h: 130, score: 0.8 };
    expect(mergeNight([truck], [pair])).toEqual([truck]);
  });

  it('drops a pair when a smaller vehicle shows through it', () => {
    const far: Detection = { cls: 'car', x: 625, y: 325, w: 30, h: 24, score: 0.6 };
    expect(mergeNight([far], [pair])).toEqual([far]);
  });
});
