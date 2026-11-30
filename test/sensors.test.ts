import { describe, expect, it } from 'vitest';
import { downFromOrientation, horizonAt, horizonFromDown, imageAxes, type Horizon, type Vec3 } from '../src/lib/sensors';

const DEG = Math.PI / 180;
const W = 720;
const H = 1280;
const F = 600;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function expectVec(v: Vec3, expected: Vec3, digits = 9) {
  for (let i = 0; i < 3; i++) expect(v[i]).toBeCloseTo(expected[i], digits);
}

/**
 * Independent check: for an image pixel (x, y), the ray is
 * X·right + Y·up + f·forward (forward = -z), with X = x − W/2 and Y = H/2 − y.
 * A point on the horizon has a ray perpendicular to the “down” vector.
 */
function rayDotDown(down: Vec3, screenAngle: number, x: number, y: number): number {
  const { right, up } = imageAxes(screenAngle);
  const X = x - W / 2;
  const Y = H / 2 - y;
  const ray: Vec3 = [X * right[0] + Y * up[0], X * right[1] + Y * up[1], X * right[2] + Y * up[2] - F];
  const n = Math.hypot(...ray) * Math.hypot(...down);
  return dot(ray, down) / n;
}

describe('downFromOrientation', () => {
  it('phone upright (beta 90, gamma 0): down points to the bottom of the screen', () => {
    expectVec(downFromOrientation(90, 0), [0, -1, 0]);
  });

  it('phone flat, screen facing up (beta 0, gamma 0): down points out the back', () => {
    expectVec(downFromOrientation(0, 0), [0, 0, -1]);
  });

  it('always returns a unit vector', () => {
    for (const [b, g] of [[10, 20], [75, -30], [-40, 80], [120, 5]]) {
      expect(Math.hypot(...downFromOrientation(b, g))).toBeCloseTo(1, 12);
    }
  });

  it('landscape, top of phone to the left (beta 0, gamma −90): down points to the phone’s left (−x)', () => {
    expectVec(downFromOrientation(0, -90), [-1, 0, 0]);
  });
});

describe('horizonFromDown — portrait', () => {
  it('phone perfectly upright: horizon in the middle, level, no roll or pitch', () => {
    const h = horizonFromDown([0, -1, 0], 0, W, H, F)!;
    expect(h).not.toBeNull();
    expect(h.y0).toBeCloseTo(H / 2, 9);
    expect(h.slope).toBeCloseTo(0, 12);
    expect(h.roll).toBeCloseTo(0, 12);
    expect(h.pitch).toBeCloseTo(0, 12);
  });

  it('does not depend on the magnitude of the down vector', () => {
    const a = horizonFromDown([0.1, -0.95, -0.2], 0, W, H, F)!;
    const b = horizonFromDown([0.3, -2.85, -0.6], 0, W, H, F)!;
    expect(b.y0).toBeCloseTo(a.y0, 9);
    expect(b.slope).toBeCloseTo(a.slope, 12);
    expect(b.roll).toBeCloseTo(a.roll, 9);
    expect(b.pitch).toBeCloseTo(a.pitch, 9);
  });

  for (const deg of [5, 10]) {
    it(`camera pitched down ${deg}°: pitch ≈ ${deg}° and the horizon rises by f·tan θ`, () => {
      const t = deg * DEG;
      const down: Vec3 = [0, -Math.cos(t), -Math.sin(t)];
      const h = horizonFromDown(down, 0, W, H, F)!;
      expect(h.pitch).toBeCloseTo(deg, 9);
      expect(h.roll).toBeCloseTo(0, 9);
      expect(h.slope).toBeCloseTo(0, 12);
      expect(h.y0).toBeCloseTo(H / 2 - F * Math.tan(t), 6);
      expect(h.y0).toBeLessThan(H / 2); // the horizon rises in the image
      // Explicit numeric check.
      expect(h.y0).toBeCloseTo(deg === 5 ? 587.507 : 534.204, 2);
      // The point (W/2, y0) is on the horizon.
      expect(rayDotDown(down, 0, W / 2, h.y0)).toBeCloseTo(0, 12);
    });
  }

  it('camera looking up: negative pitch, horizon below center', () => {
    const t = 7 * DEG;
    const h = horizonFromDown([0, -Math.cos(t), Math.sin(t)], 0, W, H, F)!;
    expect(h.pitch).toBeCloseTo(-7, 9);
    expect(h.y0).toBeCloseTo(H / 2 + F * Math.tan(t), 6);
  });

  for (const deg of [4, 12, -8]) {
    it(`${deg}° roll (right side down): roll ≈ ${deg}°, slope ≈ −tan φ`, () => {
      const p = deg * DEG;
      const down: Vec3 = [Math.sin(p), -Math.cos(p), 0];
      const h = horizonFromDown(down, 0, W, H, F)!;
      expect(h.roll).toBeCloseTo(deg, 9);
      expect(h.pitch).toBeCloseTo(0, 9);
      expect(h.y0).toBeCloseTo(H / 2, 9);

      // Expected slope, derived independently: ray (X, Y, f) is horizontal
      // ⇔ X·sin φ − Y·cos φ = 0 ⇔ Y = X·tan φ; y = H/2 − Y ⇒ dy/dx = −tan φ.
      const expectedSlope = -Math.tan(p);
      expect(h.slope).toBeCloseTo(expectedSlope, 12);
      if (deg > 0) expect(horizonAt(h, W, W)).toBeLessThan(horizonAt(h, 0, W)); // rises to the right

      // And every point of the returned line is horizontal.
      for (const x of [0, 100, W / 2, 600, W]) {
        expect(rayDotDown(down, 0, x, horizonAt(h, x, W))).toBeCloseTo(0, 12);
      }
    });
  }

  it('general case (roll + pitch): the returned line is exactly the horizon', () => {
    const down: Vec3 = [0.12, -0.97, -0.21];
    const h = horizonFromDown(down, 0, W, H, F)!;
    for (const x of [0, 180, 360, 540, 720]) {
      expect(rayDotDown(down, 0, x, horizonAt(h, x, W))).toBeCloseTo(0, 12);
    }
    // A point above the horizon looks at the sky (ray opposite to down).
    expect(rayDotDown(down, 0, W / 2, h.y0 - 50)).toBeLessThan(0);
    expect(rayDotDown(down, 0, W / 2, h.y0 + 50)).toBeGreaterThan(0);
  });

  it('phone flat on the table: no horizon', () => {
    expect(horizonFromDown([0, 0, -1], 0, W, H, F)).toBeNull();
    expect(horizonFromDown([0, 0, 1], 0, W, H, F)).toBeNull();
  });

  it('phone upside down or zero vector: no horizon', () => {
    expect(horizonFromDown([0, 1, 0], 0, W, H, F)).toBeNull();
    expect(horizonFromDown([0, 0, 0], 0, W, H, F)).toBeNull();
  });
});

describe('imageAxes', () => {
  it('portrait: right = +x, up = +y', () => {
    expect(imageAxes(0)).toEqual({ right: [1, 0, 0], up: [0, 1, 0] });
  });

  it('rounds the angle to a quarter turn and accepts negative angles', () => {
    expect(imageAxes(-90)).toEqual(imageAxes(270));
    expect(imageAxes(88)).toEqual(imageAxes(90));
    expect(imageAxes(360)).toEqual(imageAxes(0));
  });

  it('axes are always orthonormal and in the screen plane', () => {
    for (const a of [0, 90, 180, 270]) {
      const { right, up } = imageAxes(a);
      expect(dot(right, up)).toBe(0);
      expect(Math.hypot(...right)).toBe(1);
      expect(Math.hypot(...up)).toBe(1);
      expect(right[2]).toBe(0);
      expect(up[2]).toBe(0);
    }
  });

  it('internal consistency: when down is opposite the image “up”, the horizon is centered', () => {
    for (const a of [0, 90, 180, 270]) {
      const { up } = imageAxes(a);
      const h = horizonFromDown([-up[0], -up[1], -up[2]], a, W, H, F)!;
      expect(h).not.toBeNull();
      expect(h.y0).toBeCloseTo(H / 2, 9);
      expect(h.roll).toBeCloseTo(0, 9);
    }
  });
});

describe('horizonFromDown — landscape', () => {
  /*
   * screen.orientation.angle = 90 (landscape-primary, window.orientation = 90): the phone has been
   * rotated a quarter turn counterclockwise; its top points left and its right side (+x) points
   * at the sky. Down is therefore −x, which is also what downFromOrientation(0, −90) gives.
   * On screen, the image's right is the bottom of the phone (−y) and the image's top is its
   * right side (+x).
   */
  const LW = 1280;
  const LH = 720;

  it('angle 90, phone level (top to the left): horizon centered, no roll', () => {
    const down = downFromOrientation(0, -90); // [-1, 0, 0]
    const h = horizonFromDown(down, 90, LW, LH, F);
    expect(h).not.toBeNull();
    expect(h!.y0).toBeCloseTo(LH / 2, 6);
    expect(h!.roll).toBeCloseTo(0, 6);
    expect(h!.slope).toBeCloseTo(0, 9);
  });

  it('angle 270, phone level (top to the right): horizon centered, no roll', () => {
    const down = downFromOrientation(0, 90); // [1, 0, 0]
    const h = horizonFromDown(down, 270, LW, LH, F);
    expect(h).not.toBeNull();
    expect(h!.y0).toBeCloseTo(LH / 2, 6);
    expect(h!.roll).toBeCloseTo(0, 6);
  });

  it('angle 180 (upside-down portrait), phone upright upside down: horizon centered', () => {
    const h = horizonFromDown([0, 1, 0], 180, W, H, F)!;
    expect(h).not.toBeNull();
    expect(h.y0).toBeCloseTo(H / 2, 9);
    expect(h.roll).toBeCloseTo(0, 9);
  });
});

describe('horizonAt', () => {
  it('is linear in x and equals y0 at the center', () => {
    const h: Horizon = { y0: 500, slope: -0.1, roll: 0, pitch: 0 };
    expect(horizonAt(h, W / 2, W)).toBe(500);
    expect(horizonAt(h, 0, W)).toBeCloseTo(536, 9);
    expect(horizonAt(h, W, W)).toBeCloseTo(464, 9);
    const a = horizonAt(h, 100, W);
    const b = horizonAt(h, 300, W);
    const c = horizonAt(h, 500, W);
    expect(b - a).toBeCloseTo(c - b, 9);
  });
});
