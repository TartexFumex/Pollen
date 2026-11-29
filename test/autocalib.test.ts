import { describe, expect, it } from 'vitest';
import { AutoCalibrator, CAR_WIDTH, blendLearned } from '../src/lib/autocalib';
import type { Detection } from '../src/lib/detector';

const W = 720;
const H = 1280;
/** Focale (px) pour un champ horizontal de 45°. */
const F = W / 2 / Math.tan((45 / 2) * (Math.PI / 180));

/** Générateur pseudo-aléatoire reproductible (mulberry32). */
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
  /** Distance fixe (m) ; sinon tirée entre 8 et 60 m. */
  distance?: number;
}

/** Voiture suivie, vue de dos, posée sur la route à la distance Z. */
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

/** Une voiture valide, à 20 m, au centre. */
function car(over: Partial<Detection> = {}): Detection {
  const w = (F * 1.8) / 20;
  const below = (F * 1.3) / 20;
  return { cls: 'car', x: W / 2 - w / 2, y: 600 + below - 0.8 * w, w, h: 0.8 * w, score: 0.9, ...over };
}

describe('AutoCalibrator — données synthétiques', () => {
  for (const height of [1.15, 1.45]) {
    for (const horizon of [560, 700]) {
      it(`retrouve une hauteur de ${height} m (horizon à ${horizon} px) et la voie en ~150 mesures`, () => {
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

  it('reste précis sur plusieurs tirages', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed }, 150);
      const res = cal.result;
      expect(res.converged).toBe(true);
      expect(Math.abs(res.height! - 1.3) / 1.3).toBeLessThan(0.05);
      expect(Math.abs(res.lane! - 0.52)).toBeLessThan(0.02);
    }
  });

  it('ne converge pas si toutes les voitures sont à la même distance', () => {
    const { cal, accepted } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 7, distance: 20 }, 200);
    expect(accepted).toBe(200);
    const res = cal.result;
    expect(res.converged).toBe(false);
    expect(res.progress).toBeLessThan(1);
    // La hauteur est quand même estimée, mais l'apprentissage n'est pas validé.
    expect(res.height).not.toBeNull();
  });

  it('ne converge pas avant le nombre minimal de mesures', () => {
    const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 3 }, 40);
    const res = cal.result;
    expect(res.converged).toBe(false);
    expect(res.progress).toBeGreaterThan(0);
    expect(res.progress).toBeLessThan(1);
  });

  it('garde une fenêtre glissante de 800 mesures au plus', () => {
    const { cal } = run({ height: 1.3, horizon: 620, lane: 0.52, seed: 11 }, 900);
    expect(cal.result.samples).toBeLessThanOrEqual(800);
  });
});

describe('AutoCalibrator — filtrage des détections', () => {
  it('accepte une voiture normale et en déduit h = below / w · 1,8', () => {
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

  it('refuse les camions, bus et motos', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car({ cls: 'truck' }), W, H, 600, 0)).toBe(false);
    expect(cal.add(car({ cls: 'bus' }), W, H, 600, 1000)).toBe(false);
    expect(cal.add(car({ cls: 'motorcycle' }), W, H, 600, 2000)).toBe(false);
    expect(cal.result.samples).toBe(0);
  });

  it('refuse les voitures coupées par le bord de l’image', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add({ ...d, x: 0 }, W, H, 600, 0)).toBe(false);
    expect(cal.add({ ...d, x: W - d.w }, W, H, 600, 1000)).toBe(false);
    expect(cal.add({ ...d, y: H - d.h }, W, H, H - 400, 2000)).toBe(false);
  });

  it('refuse les voitures trop petites (trop loin) ou trop grandes (trop près)', () => {
    const cal = new AutoCalibrator();
    const tiny = 0.03 * W;
    expect(cal.add(car({ w: tiny, h: 0.8 * tiny, x: 300, y: 620 }), W, H, 600, 0)).toBe(false);
    const huge = 0.6 * W;
    expect(cal.add(car({ w: huge, h: 0.8 * huge, x: 100, y: 700 }), W, H, 300, 1000)).toBe(false);
  });

  it('refuse une boîte qui n’a pas les proportions d’une voiture vue de dos', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add({ ...d, h: 0.3 * d.w, y: d.y + d.h - 0.3 * d.w }, W, H, 600, 0)).toBe(false);
    expect(cal.add({ ...d, h: 1.5 * d.w, y: d.y + d.h - 1.5 * d.w }, W, H, 600, 1000)).toBe(false);
  });

  it('refuse une voiture au-dessus de l’horizon ou une hauteur aberrante', () => {
    const cal = new AutoCalibrator();
    const d = car();
    expect(cal.add(d, W, H, d.y + d.h + 10, 0)).toBe(false); // bas de la voiture au-dessus de l'horizon
    expect(cal.add(d, W, H, d.y + d.h - 0.2 * d.w, 1000)).toBe(false); // h ≈ 0,36 m
    expect(cal.add(d, W, H, d.y + d.h - 1.5 * d.w, 2000)).toBe(false); // h ≈ 2,7 m
  });

  it('refuse les mesures trop rapprochées (moins de 150 ms)', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car(), W, H, 600, 1000)).toBe(true);
    expect(cal.add(car(), W, H, 600, 1100)).toBe(false);
    expect(cal.add(car(), W, H, 600, 1149)).toBe(false);
    expect(cal.add(car(), W, H, 600, 1150)).toBe(true);
    expect(cal.result.samples).toBe(2);
  });

  it('une détection refusée ne repousse pas la mesure suivante', () => {
    const cal = new AutoCalibrator();
    expect(cal.add(car(), W, H, 600, 0)).toBe(true);
    expect(cal.add(car({ cls: 'truck' }), W, H, 600, 200)).toBe(false);
    expect(cal.add(car(), W, H, 600, 250)).toBe(true);
  });

  it('avant 10 mesures, ni hauteur ni voie', () => {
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
  it('sans valeur connue, prend la nouvelle', () => {
    expect(blendLearned(null, 5, 1.4, 1)).toBe(1.4);
    expect(blendLearned(1.2, 0, 1.4, 1)).toBe(1.4);
  });

  it('fait une moyenne pondérée', () => {
    expect(blendLearned(1.2, 3, 1.6, 1)).toBeCloseTo(1.3, 12);
    expect(blendLearned(1.2, 1, 1.6, 1)).toBeCloseTo(1.4, 12);
    expect(blendLearned(1.2, 1, 1.6, 3)).toBeCloseTo(1.5, 12);
  });

  it('reste entre les deux valeurs', () => {
    const v = blendLearned(1.1, 7, 1.5, 2);
    expect(v).toBeGreaterThan(1.1);
    expect(v).toBeLessThan(1.5);
  });
});
