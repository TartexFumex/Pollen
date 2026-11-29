import { describe, expect, it } from 'vitest';
import { estimateDistance, focalPx, hfovFromMeasure, pickLead, type Detection } from '../src/lib/detector';
import type { Calibration } from '../src/lib/types';

const W = 1280;
const H = 720;
const CALIB: Calibration = { hfov: 65, height: 1.25, horizon: 0.45, lane: 0.5 };

/** Voiture « parfaite » à `dist` mètres, centrée dans la voie, posée sur la route. */
function carAt(dist: number, c: Calibration = CALIB, cls = 'car', width = 1.8): Detection {
  const f = focalPx(W, c.hfov);
  const w = (f * width) / dist;
  const h = w * 0.8;
  const bottom = c.horizon * H + (f * c.height) / dist;
  return { cls, x: W * c.lane - w / 2, y: bottom - h, w, h, score: 0.9 };
}

describe('focale', () => {
  it('donne une focale égale à la demi-largeur pour 90° de champ', () => {
    expect(focalPx(1000, 90)).toBeCloseTo(500, 6);
  });
});

describe('choix de la voiture de devant', () => {
  it('garde la voiture dans notre voie et ignore les voisines', () => {
    const ours = carAt(30);
    const left: Detection = { ...carAt(12), x: 40 };
    expect(pickLead([left, ours], W, H, CALIB.lane)).toBe(ours);
  });

  it('préfère la plus proche quand deux voitures sont dans l’axe', () => {
    const far = carAt(60);
    const near = carAt(20);
    expect(pickLead([far, near], W, H, CALIB.lane)).toBe(near);
  });

  it('ignore ce qui est trop haut dans l’image (panneau, pont)', () => {
    const sign: Detection = { cls: 'truck', x: W / 2 - 100, y: 10, w: 200, h: 80, score: 0.8 };
    expect(pickLead([sign], W, H, CALIB.lane)).toBeNull();
    expect(pickLead([], W, H, CALIB.lane)).toBeNull();
  });
});

describe('estimation de la distance', () => {
  it.each([8, 15, 30, 60])('retrouve une voiture à %i m', (d) => {
    expect(estimateDistance(carAt(d), W, H, CALIB)).toBeCloseTo(d, 5);
  });

  it('tient compte de la largeur d’un camion', () => {
    expect(estimateDistance(carAt(25, CALIB, 'truck', 2.5), W, H, CALIB)).toBeCloseTo(25, 5);
  });

  it('se fie au sol quand la voiture est coupée par le bord de l’image', () => {
    const cut = { ...carAt(10), x: 0, w: 120 };
    const f = focalPx(W, CALIB.hfov);
    const byGround = (f * CALIB.height) / (cut.y + cut.h - CALIB.horizon * H);
    expect(estimateDistance(cut, W, H, CALIB)).toBeCloseTo(byGround, 6);
  });

  it('se fie à la largeur si la voiture touche l’horizon', () => {
    const d = { ...carAt(40), y: CALIB.horizon * H - 50, h: 50 };
    const f = focalPx(W, CALIB.hfov);
    expect(estimateDistance(d, W, H, CALIB)).toBeCloseTo((f * 1.8) / d.w, 6);
  });
});

describe('calibrage', () => {
  it('retrouve l’angle de champ à partir d’une voiture à distance connue', () => {
    for (const hfov of [50, 65, 80]) {
      const c = { ...CALIB, hfov };
      expect(hfovFromMeasure(carAt(10, c), W, 10)).toBeCloseTo(hfov, 6);
    }
  });
});
