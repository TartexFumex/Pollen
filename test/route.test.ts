import { describe, expect, it } from 'vitest';
import { DemoSim } from '../src/lib/engine';
import { decodeRoute, distanceM, fmtDistance, layoutRoute, MAX_POINTS, RouteRecorder, routeStats } from '../src/lib/route';

/** Point `m` meters east of a fixed starting point. */
const LAT = 45.76;
const east = (m: number) => 4.84 + m / (111320 * Math.cos((LAT * Math.PI) / 180));

describe('route recording', () => {
  it('keeps at most one point every 15 m and ignores inaccurate positions', () => {
    const r = new RouteRecorder();
    expect(r.add(LAT, east(0))).toBe(true);
    expect(r.add(LAT, east(5))).toBe(false);
    expect(r.add(LAT, east(30), 120)).toBe(false);
    expect(r.add(LAT, east(30), 10)).toBe(true);
    expect(r.add(NaN, east(60))).toBe(false);
    expect(r.length).toBe(2);
  });

  it('colors each segment with the worst zone seen since the previous point', () => {
    const r = new RouteRecorder();
    r.mark(3);
    r.add(LAT, east(0));
    r.mark(1);
    r.mark(3);
    r.mark(1);
    r.add(LAT, east(20));
    r.mark(2);
    r.add(LAT, east(40));
    r.mark(0);
    r.add(LAT, east(60));
    expect(decodeRoute(r.result()).map((p) => p.zone)).toEqual(['arret', 'danger', 'attention', 'arret']);
  });

  it('no route without at least two points', () => {
    const r = new RouteRecorder();
    expect(r.result()).toBeUndefined();
    r.add(LAT, east(0));
    expect(r.result()).toBeUndefined();
    expect(decodeRoute(undefined)).toEqual([]);
  });

  it('stays compact on a very long trip without losing red segments or the end point', () => {
    const r = new RouteRecorder();
    const n = 10_000; // 150 km
    for (let i = 0; i < n; i++) {
      r.mark(i === 7001 ? 3 : 1);
      r.add(LAT + i * 0.00014, east(0));
    }
    expect(r.length).toBeLessThanOrEqual(MAX_POINTS);
    const pts = decodeRoute(r.result());
    expect(pts.some((p) => p.zone === 'danger')).toBe(true);
    expect(pts.at(-1)!.lat).toBeCloseTo(LAT + (n - 1) * 0.00014, 5);
    // Encoded as integers: ≈ 1 m precision, about 6 numbers per 15 m.
    expect(r.result()!.every(Number.isInteger)).toBe(true);
    expect(routeStats(pts).total).toBeGreaterThan(150_000);
  });
});

describe('measurements and drawing', () => {
  it('haversine distance', () => {
    expect(distanceM(LAT, east(0), LAT, east(1000))).toBeCloseTo(1000, -1);
  });

  it('length per zone', () => {
    const r = new RouteRecorder();
    r.add(LAT, east(0));
    r.mark(1);
    r.add(LAT, east(600));
    r.mark(3);
    r.add(LAT, east(800));
    const { total, byZone } = routeStats(decodeRoute(r.result()));
    expect(total).toBeCloseTo(800, -1);
    expect(byZone.sur).toBeCloseTo(600, -1);
    expect(byZone.danger).toBeCloseTo(200, -1);
  });

  it('splits the route into contiguous same-color segments within the frame', () => {
    const r = new RouteRecorder();
    r.add(LAT, east(0));
    for (const [m, z] of [[100, 1], [200, 1], [300, 3], [400, 3], [500, 1]] as const) {
      r.mark(z);
      r.add(LAT, east(m));
    }
    const l = layoutRoute(decodeRoute(r.result()), 340, 220, 20)!;
    expect(l.runs.map((x) => x.zone)).toEqual(['sur', 'danger', 'sur']);
    // Each segment starts where the previous one ends.
    expect(l.runs[1].points.split(' ')[0]).toBe(l.runs[0].points.split(' ').at(-1));
    const xy = l.runs.flatMap((x) => x.points.split(' ').map((p) => p.split(',').map(Number)));
    for (const [x, y] of xy) {
      expect(x).toBeGreaterThanOrEqual(20);
      expect(x).toBeLessThanOrEqual(320);
      expect(y).toBeGreaterThanOrEqual(20);
      expect(y).toBeLessThanOrEqual(220 - 34);
    }
    // Eastbound trip: start on the left, end on the right.
    expect(l.start.x).toBeLessThan(l.end.x);
    expect(l.scale.px).toBeGreaterThan(0);
    expect(l.scale.px).toBeLessThanOrEqual(340 * 0.3);
  });

  it('north is up', () => {
    const pts = [
      { lat: LAT, lon: 4.84, zone: 'sur' as const },
      { lat: LAT + 0.01, lon: 4.84, zone: 'sur' as const },
    ];
    const l = layoutRoute(pts)!;
    expect(l.end.y).toBeLessThan(l.start.y);
  });

  it('distance formatting', () => {
    expect(fmtDistance(447)).toBe('450 m');
    expect(fmtDistance(12_400)).toBe('12,4 km');
    expect(fmtDistance(153_000)).toBe('153 km');
  });
});

describe('demo mode route', () => {
  it('the simulation moves at the displayed speed', () => {
    const sim = new DemoSim();
    sim.scenario = 'sur';
    let now = 1000;
    sim.step(now);
    const lat0 = sim.lat;
    const lon0 = sim.lon;
    let path = 0;
    let [plat, plon] = [lat0, lon0];
    for (let i = 0; i < 600; i++) {
      now += 50;
      sim.step(now);
      path += distanceM(plat, plon, sim.lat, sim.lon);
      [plat, plon] = [sim.lat, sim.lon];
    }
    // 30 s at around 80–86 km/h ≈ 700 m.
    expect(path).toBeGreaterThan(600);
    expect(path).toBeLessThan(760);
  });
});
