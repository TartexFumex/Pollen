import { describe, expect, it } from 'vitest';
import { estimateDistance } from '../src/lib/detector';
import { DemoSim } from '../src/lib/engine';
import type { Calibration } from '../src/lib/types';

const CALIB: Calibration = { hfov: 65, height: 1.25, horizon: 0.42, lane: 0.5 };
const W = 1280;
const H = 720;

/** Fait rouler la simulation pendant `secs` secondes, par pas de 50 ms. */
function run(sim: DemoSim, secs: number, from = 1000): number {
  let now = from;
  for (let i = 0; i < secs * 20; i++) {
    now += 50;
    sim.step(now);
  }
  return now;
}

describe('simulation du mode démo', () => {
  it.each([
    ['sur', 2.6],
    ['attention', 1.5],
    ['danger', 0.7],
  ] as const)('tient le temps d’écart du scénario « %s »', (scenario, gap) => {
    const sim = new DemoSim();
    sim.scenario = scenario;
    run(sim, 30);
    expect(sim.speedMs * 3.6).toBeCloseTo(86, 0);
    expect(sim.dist / sim.speedMs).toBeCloseTo(gap, 1);
  });

  it('la voiture dessinée est vue par le détecteur à la bonne distance', () => {
    const sim = new DemoSim();
    sim.scenario = 'attention';
    run(sim, 30);
    const d = sim.detection(W, H, CALIB);
    expect(d).not.toBeNull();
    // Bruit de ±1 % sur la taille de la boîte.
    expect(Math.abs(estimateDistance(d!, W, H, CALIB) - sim.dist) / sim.dist).toBeLessThan(0.02);
  });

  it('le scénario automatique finit par un arrêt', () => {
    const sim = new DemoSim();
    // Phases : 8 + 7 + 6 + 5 + 5 + 7 s, puis 6 s à l’arrêt.
    run(sim, 43);
    expect(sim.speedMs).toBeLessThan(2);
  });
});
