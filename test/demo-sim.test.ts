import { describe, expect, it } from 'vitest';
import { estimateDistance } from '../src/lib/detector';
import { DemoSim } from '../src/lib/engine';
import type { Calibration } from '../src/lib/types';

const CALIB: Calibration = { hfov: 65, height: 1.25, horizon: 0.42, lane: 0.5 };
const W = 1280;
const H = 720;

/** Runs the simulation for `secs` seconds, in 50 ms steps. */
function run(sim: DemoSim, secs: number, from = 1000): number {
  let now = from;
  for (let i = 0; i < secs * 20; i++) {
    now += 50;
    sim.step(now);
  }
  return now;
}

describe('demo mode simulation', () => {
  it.each([
    ['sur', 2.6],
    ['attention', 1.5],
    ['danger', 0.7],
  ] as const)('holds the time gap of the "%s" scenario', (scenario, gap) => {
    const sim = new DemoSim();
    sim.scenario = scenario;
    run(sim, 30);
    expect(sim.speedMs * 3.6).toBeCloseTo(86, 0);
    expect(sim.dist / sim.speedMs).toBeCloseTo(gap, 1);
  });

  it('the drawn car is seen by the detector at the right distance', () => {
    const sim = new DemoSim();
    sim.scenario = 'attention';
    run(sim, 30);
    const d = sim.detection(W, H, CALIB);
    expect(d).not.toBeNull();
    // ±1% noise on the box size.
    expect(Math.abs(estimateDistance(d!, W, H, CALIB) - sim.dist) / sim.dist).toBeLessThan(0.02);
  });

  it('the automatic scenario ends with a stop', () => {
    const sim = new DemoSim();
    // Phases: 8 + 7 + 6 + 5 + 5 + 7 s, then 6 s stopped.
    run(sim, 43);
    expect(sim.speedMs).toBeLessThan(2);
  });
});
