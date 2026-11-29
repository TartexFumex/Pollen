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
 * Vérification indépendante : pour un pixel (x, y) de l'image, le rayon vaut
 * X·droite + Y·haut + f·avant (avant = -z), avec X = x − W/2 et Y = H/2 − y.
 * Un point de l'horizon a un rayon perpendiculaire au vecteur « bas ».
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
  it('téléphone debout (beta 90, gamma 0) : le bas est vers le bas de l’écran', () => {
    expectVec(downFromOrientation(90, 0), [0, -1, 0]);
  });

  it('téléphone à plat écran vers le ciel (beta 0, gamma 0) : le bas sort par le dos', () => {
    expectVec(downFromOrientation(0, 0), [0, 0, -1]);
  });

  it('renvoie toujours un vecteur unitaire', () => {
    for (const [b, g] of [[10, 20], [75, -30], [-40, 80], [120, 5]]) {
      expect(Math.hypot(...downFromOrientation(b, g))).toBeCloseTo(1, 12);
    }
  });

  it('paysage, haut du téléphone à gauche (beta 0, gamma −90) : le bas est vers la gauche du téléphone (−x)', () => {
    expectVec(downFromOrientation(0, -90), [-1, 0, 0]);
  });
});

describe('horizonFromDown — portrait', () => {
  it('téléphone bien droit : horizon au milieu, horizontal, sans roulis ni plongée', () => {
    const h = horizonFromDown([0, -1, 0], 0, W, H, F)!;
    expect(h).not.toBeNull();
    expect(h.y0).toBeCloseTo(H / 2, 9);
    expect(h.slope).toBeCloseTo(0, 12);
    expect(h.roll).toBeCloseTo(0, 12);
    expect(h.pitch).toBeCloseTo(0, 12);
  });

  it('ne dépend pas de la norme du vecteur bas', () => {
    const a = horizonFromDown([0.1, -0.95, -0.2], 0, W, H, F)!;
    const b = horizonFromDown([0.3, -2.85, -0.6], 0, W, H, F)!;
    expect(b.y0).toBeCloseTo(a.y0, 9);
    expect(b.slope).toBeCloseTo(a.slope, 12);
    expect(b.roll).toBeCloseTo(a.roll, 9);
    expect(b.pitch).toBeCloseTo(a.pitch, 9);
  });

  for (const deg of [5, 10]) {
    it(`caméra qui plonge de ${deg}° : pitch ≈ ${deg}° et l’horizon monte de f·tan θ`, () => {
      const t = deg * DEG;
      const down: Vec3 = [0, -Math.cos(t), -Math.sin(t)];
      const h = horizonFromDown(down, 0, W, H, F)!;
      expect(h.pitch).toBeCloseTo(deg, 9);
      expect(h.roll).toBeCloseTo(0, 9);
      expect(h.slope).toBeCloseTo(0, 12);
      expect(h.y0).toBeCloseTo(H / 2 - F * Math.tan(t), 6);
      expect(h.y0).toBeLessThan(H / 2); // l'horizon monte dans l'image
      // Contrôle numérique explicite.
      expect(h.y0).toBeCloseTo(deg === 5 ? 587.507 : 534.204, 2);
      // Le point (W/2, y0) est bien sur l'horizon.
      expect(rayDotDown(down, 0, W / 2, h.y0)).toBeCloseTo(0, 12);
    });
  }

  it('caméra qui regarde vers le haut : pitch négatif, horizon plus bas que le centre', () => {
    const t = 7 * DEG;
    const h = horizonFromDown([0, -Math.cos(t), Math.sin(t)], 0, W, H, F)!;
    expect(h.pitch).toBeCloseTo(-7, 9);
    expect(h.y0).toBeCloseTo(H / 2 + F * Math.tan(t), 6);
  });

  for (const deg of [4, 12, -8]) {
    it(`roulis de ${deg}° (côté droit vers le bas) : roll ≈ ${deg}°, pente ≈ −tan φ`, () => {
      const p = deg * DEG;
      const down: Vec3 = [Math.sin(p), -Math.cos(p), 0];
      const h = horizonFromDown(down, 0, W, H, F)!;
      expect(h.roll).toBeCloseTo(deg, 9);
      expect(h.pitch).toBeCloseTo(0, 9);
      expect(h.y0).toBeCloseTo(H / 2, 9);

      // Pente attendue, dérivée indépendamment : rayon (X, Y, f) horizontal
      // ⇔ X·sin φ − Y·cos φ = 0 ⇔ Y = X·tan φ ; y = H/2 − Y ⇒ dy/dx = −tan φ.
      const expectedSlope = -Math.tan(p);
      expect(h.slope).toBeCloseTo(expectedSlope, 12);
      if (deg > 0) expect(horizonAt(h, W, W)).toBeLessThan(horizonAt(h, 0, W)); // monte vers la droite

      // Et chaque point de la droite renvoyée est bien horizontal.
      for (const x of [0, 100, W / 2, 600, W]) {
        expect(rayDotDown(down, 0, x, horizonAt(h, x, W))).toBeCloseTo(0, 12);
      }
    });
  }

  it('cas général (roulis + plongée) : la droite renvoyée est exactement l’horizon', () => {
    const down: Vec3 = [0.12, -0.97, -0.21];
    const h = horizonFromDown(down, 0, W, H, F)!;
    for (const x of [0, 180, 360, 540, 720]) {
      expect(rayDotDown(down, 0, x, horizonAt(h, x, W))).toBeCloseTo(0, 12);
    }
    // Un point au-dessus de l'horizon regarde vers le ciel (rayon opposé au bas).
    expect(rayDotDown(down, 0, W / 2, h.y0 - 50)).toBeLessThan(0);
    expect(rayDotDown(down, 0, W / 2, h.y0 + 50)).toBeGreaterThan(0);
  });

  it('téléphone à plat sur la table : pas d’horizon', () => {
    expect(horizonFromDown([0, 0, -1], 0, W, H, F)).toBeNull();
    expect(horizonFromDown([0, 0, 1], 0, W, H, F)).toBeNull();
  });

  it('téléphone à l’envers ou vecteur nul : pas d’horizon', () => {
    expect(horizonFromDown([0, 1, 0], 0, W, H, F)).toBeNull();
    expect(horizonFromDown([0, 0, 0], 0, W, H, F)).toBeNull();
  });
});

describe('imageAxes', () => {
  it('portrait : droite = +x, haut = +y', () => {
    expect(imageAxes(0)).toEqual({ right: [1, 0, 0], up: [0, 1, 0] });
  });

  it('arrondit l’angle au quart de tour et accepte les angles négatifs', () => {
    expect(imageAxes(-90)).toEqual(imageAxes(270));
    expect(imageAxes(88)).toEqual(imageAxes(90));
    expect(imageAxes(360)).toEqual(imageAxes(0));
  });

  it('les axes sont toujours orthonormés et dans le plan de l’écran', () => {
    for (const a of [0, 90, 180, 270]) {
      const { right, up } = imageAxes(a);
      expect(dot(right, up)).toBe(0);
      expect(Math.hypot(...right)).toBe(1);
      expect(Math.hypot(...up)).toBe(1);
      expect(right[2]).toBe(0);
      expect(up[2]).toBe(0);
    }
  });

  it('cohérence interne : quand le bas est l’opposé du « haut » de l’image, l’horizon est centré', () => {
    for (const a of [0, 90, 180, 270]) {
      const { up } = imageAxes(a);
      const h = horizonFromDown([-up[0], -up[1], -up[2]], a, W, H, F)!;
      expect(h).not.toBeNull();
      expect(h.y0).toBeCloseTo(H / 2, 9);
      expect(h.roll).toBeCloseTo(0, 9);
    }
  });
});

describe('horizonFromDown — paysage', () => {
  /*
   * screen.orientation.angle = 90 (landscape-primary, window.orientation = 90) : le téléphone a été
   * tourné d'un quart de tour dans le sens inverse des aiguilles d'une montre ; son haut pointe à
   * gauche, son côté droit (+x) pointe vers le ciel. Le bas vaut donc −x, ce que donne aussi
   * downFromOrientation(0, −90). À l'écran, la droite de l'image est le bas du téléphone (−y)
   * et le haut de l'image son côté droit (+x).
   */
  const LW = 1280;
  const LH = 720;

  it('angle 90, téléphone droit (haut à gauche) : horizon au centre, sans roulis', () => {
    const down = downFromOrientation(0, -90); // [-1, 0, 0]
    const h = horizonFromDown(down, 90, LW, LH, F);
    expect(h).not.toBeNull();
    expect(h!.y0).toBeCloseTo(LH / 2, 6);
    expect(h!.roll).toBeCloseTo(0, 6);
    expect(h!.slope).toBeCloseTo(0, 9);
  });

  it('angle 270, téléphone droit (haut à droite) : horizon au centre, sans roulis', () => {
    const down = downFromOrientation(0, 90); // [1, 0, 0]
    const h = horizonFromDown(down, 270, LW, LH, F);
    expect(h).not.toBeNull();
    expect(h!.y0).toBeCloseTo(LH / 2, 6);
    expect(h!.roll).toBeCloseTo(0, 6);
  });

  it('angle 180 (portrait inversé), téléphone droit tête en bas : horizon au centre', () => {
    const h = horizonFromDown([0, 1, 0], 180, W, H, F)!;
    expect(h).not.toBeNull();
    expect(h.y0).toBeCloseTo(H / 2, 9);
    expect(h.roll).toBeCloseTo(0, 9);
  });
});

describe('horizonAt', () => {
  it('est linéaire en x et vaut y0 au centre', () => {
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
