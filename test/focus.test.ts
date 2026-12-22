import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { farCandidates, FocusKeeper, roadPoint, sharpness, type FocusState, type FocusTrack } from '../src/lib/focus';

interface Applied {
  zoom?: number;
  focusMode?: string;
  focusDistance?: number;
  pointsOfInterest?: { x: number; y: number }[];
}

/** Fake phone: `sharp` gives the sharpness of the road for the current lens settings. */
class Phone implements FocusTrack {
  readyState = 'live';
  calls: Applied[] = [];
  now: Applied = {};
  constructor(
    private caps: object,
    private sharp: (s: Applied) => number,
    private accept = true,
  ) {}
  getCapabilities() {
    return this.caps;
  }
  getSettings() {
    return this.now;
  }
  async applyConstraints(c: MediaTrackConstraints) {
    const s = c.advanced![0] as Applied;
    this.calls.push(s);
    if (this.accept || s.focusMode !== 'manual') this.now = s;
  }
  measure = () => this.sharp(this.now);
}

const CAPS = { focusMode: ['manual', 'continuous'], focusDistance: { min: 0.1, max: 8 }, zoom: { min: 1, max: 8 } };
const point = () => ({ x: 0.5, y: 0.45 });

function run(phone: Phone, busy?: () => boolean) {
  const states: FocusState[] = [];
  const keeper = new FocusKeeper({ track: phone, point, measure: phone.measure, onState: (s) => states.push(s), busy });
  void keeper.start();
  return { keeper, states };
}

function allowPoints(ok: boolean) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getSupportedConstraints: () => ({ pointsOfInterest: ok }) },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  allowPoints(true);
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('focus control', () => {
  it('locks the lens far away when autofocus is caught by the dashboard', async () => {
    const phone = new Phone(CAPS, (s) => (s.focusMode === 'manual' && s.focusDistance === 8 ? 0.2 : 0.05));
    const { keeper } = run(phone);
    await vi.advanceTimersByTimeAsync(3000);
    expect(keeper.state).toBe('locked');
    expect(phone.now).toEqual({ zoom: 1, pointsOfInterest: [point()], focusMode: 'manual', focusDistance: 8 });
  });

  it('copes with a phone that reads the distance as diopters', async () => {
    const phone = new Phone(CAPS, (s) => (s.focusMode !== 'manual' ? 0.15 : s.focusDistance === 0.1 ? 0.2 : 0.01));
    const { keeper } = run(phone);
    await vi.advanceTimersByTimeAsync(4000);
    expect(keeper.state).toBe('locked');
    expect(phone.now.focusDistance).toBe(0.1);
  });

  it('returns to autofocus when the lock blurs the road, then tries again later', async () => {
    let onRoad = false;
    const phone = new Phone(CAPS, (s) => (s.focusMode !== 'manual' ? 0.2 : onRoad ? 0.2 : 0.02));
    const { keeper } = run(phone);
    await vi.advanceTimersByTimeAsync(4000);
    expect(keeper.state).toBe('aimed');
    expect(phone.now.focusMode).toBe('continuous');
    onRoad = true;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(keeper.state).toBe('locked');
  });

  it('does not lock without enough detail to judge', async () => {
    const phone = new Phone(CAPS, () => 0.01);
    const { keeper } = run(phone);
    await vi.advanceTimersByTimeAsync(4000);
    expect(keeper.state).toBe('aimed');
    expect(phone.now.focusMode).toBe('continuous');
  });

  it('does not claim a lock the phone silently ignored', async () => {
    const phone = new Phone(CAPS, () => 0.2, false);
    const { keeper } = run(phone);
    await vi.advanceTimersByTimeAsync(4000);
    expect(keeper.state).toBe('aimed');
  });

  it('never tries again while a car is being followed, nor after stop', async () => {
    let following = true;
    const phone = new Phone(CAPS, (s) => (s.focusMode === 'manual' ? 0.02 : 0.2));
    const { keeper } = run(phone, () => following);
    await vi.advanceTimersByTimeAsync(4000);
    const n = phone.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(phone.calls.length).toBe(n);
    following = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(phone.calls.length).toBeGreaterThan(n);
    keeper.stop();
    const m = phone.calls.length;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(phone.calls.length).toBe(m);
  });

  it('only aims autofocus when manual focus is missing', async () => {
    const phone = new Phone({ focusMode: ['continuous'] }, () => 0.2);
    const { states } = run(phone);
    await vi.advanceTimersByTimeAsync(3000);
    expect(states).toEqual(['aimed']);
    expect(phone.calls).toEqual([{ pointsOfInterest: [point()], focusMode: 'continuous' }]);
  });

  it('reports phones without any focus control', async () => {
    allowPoints(false);
    const phone = new Phone({}, () => 0.2);
    const { states } = run(phone);
    await vi.advanceTimersByTimeAsync(3000);
    expect(states).toEqual(['unsupported']);
    expect(phone.calls).toEqual([]);
  });
});

describe('focus helpers', () => {
  it('stays within the range announced by the phone', () => {
    expect(farCandidates({ min: 0.1, max: 5 })).toEqual([5, 0.1]);
    expect(farCandidates({ min: 0.07, max: Infinity })).toEqual([10, 0.1]);
    expect(farCandidates({ min: 0, max: 0 })).toEqual([]);
    expect(farCandidates(undefined)).toEqual([]);
  });

  it('aims above the dashboard', () => {
    expect(roadPoint(0.45, 1).y).toBe(0.45);
    expect(roadPoint(0.5, 0.55).y).toBeCloseTo(0.45, 6);
  });

  it('finds a sharp edge sharper than a gradual one', () => {
    const image = (f: (x: number) => number) => {
      const d = new Uint8ClampedArray(64 * 32 * 4);
      for (let i = 0; i < 64 * 32; i++) d.fill(f(i % 64), i * 4, i * 4 + 3);
      return sharpness(d, 64, 32);
    };
    const sharp = image((x) => (x % 16 < 8 ? 40 : 200));
    const blurred = image((x) => 120 + 80 * Math.sin((x / 16) * 2 * Math.PI));
    expect(sharp).toBeGreaterThan(blurred * 2);
  });
});
