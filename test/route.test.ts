import { describe, expect, it } from 'vitest';
import { DemoSim } from '../src/lib/engine';
import { decodeRoute, distanceM, fmtDistance, layoutRoute, MAX_POINTS, RouteRecorder, routeStats } from '../src/lib/route';

/** Point à `m` mètres vers l'est d'un point de départ fixe. */
const LAT = 45.76;
const east = (m: number) => 4.84 + m / (111320 * Math.cos((LAT * Math.PI) / 180));

describe('enregistrement du tracé', () => {
  it('garde un point tous les 15 m au plus et ignore les positions imprécises', () => {
    const r = new RouteRecorder();
    expect(r.add(LAT, east(0))).toBe(true);
    expect(r.add(LAT, east(5))).toBe(false);
    expect(r.add(LAT, east(30), 120)).toBe(false);
    expect(r.add(LAT, east(30), 10)).toBe(true);
    expect(r.add(NaN, east(60))).toBe(false);
    expect(r.length).toBe(2);
  });

  it('colore chaque tronçon avec la pire zone vue depuis le point précédent', () => {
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

  it('pas de tracé sans au moins deux points', () => {
    const r = new RouteRecorder();
    expect(r.result()).toBeUndefined();
    r.add(LAT, east(0));
    expect(r.result()).toBeUndefined();
    expect(decodeRoute(undefined)).toEqual([]);
  });

  it('reste compact sur un très long trajet, sans perdre les tronçons rouges ni l’arrivée', () => {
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
    // Encodé en entiers : ≈ 1 m de précision, environ 6 nombres par 15 m.
    expect(r.result()!.every(Number.isInteger)).toBe(true);
    expect(routeStats(pts).total).toBeGreaterThan(150_000);
  });
});

describe('mesures et dessin', () => {
  it('distance haversine', () => {
    expect(distanceM(LAT, east(0), LAT, east(1000))).toBeCloseTo(1000, -1);
  });

  it('longueur par zone', () => {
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

  it('découpe le tracé en tronçons de même couleur, qui se touchent, dans le cadre', () => {
    const r = new RouteRecorder();
    r.add(LAT, east(0));
    for (const [m, z] of [[100, 1], [200, 1], [300, 3], [400, 3], [500, 1]] as const) {
      r.mark(z);
      r.add(LAT, east(m));
    }
    const l = layoutRoute(decodeRoute(r.result()), 340, 220, 20)!;
    expect(l.runs.map((x) => x.zone)).toEqual(['sur', 'danger', 'sur']);
    // Chaque tronçon commence là où finit le précédent.
    expect(l.runs[1].points.split(' ')[0]).toBe(l.runs[0].points.split(' ').at(-1));
    const xy = l.runs.flatMap((x) => x.points.split(' ').map((p) => p.split(',').map(Number)));
    for (const [x, y] of xy) {
      expect(x).toBeGreaterThanOrEqual(20);
      expect(x).toBeLessThanOrEqual(320);
      expect(y).toBeGreaterThanOrEqual(20);
      expect(y).toBeLessThanOrEqual(220 - 34);
    }
    // Trajet vers l'est : départ à gauche, arrivée à droite.
    expect(l.start.x).toBeLessThan(l.end.x);
    expect(l.scale.px).toBeGreaterThan(0);
    expect(l.scale.px).toBeLessThanOrEqual(340 * 0.3);
  });

  it('nord en haut', () => {
    const pts = [
      { lat: LAT, lon: 4.84, zone: 'sur' as const },
      { lat: LAT + 0.01, lon: 4.84, zone: 'sur' as const },
    ];
    const l = layoutRoute(pts)!;
    expect(l.end.y).toBeLessThan(l.start.y);
  });

  it('format des distances', () => {
    expect(fmtDistance(447)).toBe('450 m');
    expect(fmtDistance(12_400)).toBe('12,4 km');
    expect(fmtDistance(153_000)).toBe('153 km');
  });
});

describe('tracé du mode démo', () => {
  it('la simulation avance à la vitesse affichée', () => {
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
    // 30 s autour de 80–86 km/h ≈ 700 m.
    expect(path).toBeGreaterThan(600);
    expect(path).toBeLessThan(760);
  });
});
