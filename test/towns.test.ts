import { describe, expect, it } from 'vitest';
import raw from '../src/data/towns-fr.json';
import { layoutRoute, type RoutePoint } from '../src/lib/route';
import { decodeTowns, loadTowns, pickLabels, townRadius, townsAlong, type Town } from '../src/lib/towns';

const line = (lat1: number, lon1: number, lat2: number, lon2: number, n = 50): RoutePoint[] =>
  Array.from({ length: n }, (_, i) => ({ lat: lat1 + ((lat2 - lat1) * i) / (n - 1), lon: lon1 + ((lon2 - lon1) * i) / (n - 1), zone: 'sur' }));

describe('bundled town list', () => {
  it('decodes and contains French towns with more than 1,000 inhabitants', async () => {
    const towns = decodeTowns(raw as (string | number)[]);
    expect(towns.length).toBeGreaterThan(8000);
    expect(towns[0]).toMatchObject({ name: 'Paris' });
    expect(towns[0].lat).toBeCloseTo(48.85, 1);
    expect(towns[0].population).toBeGreaterThan(2_000_000);
    expect(towns.every((t) => t.population >= 1000 && t.name.length > 0)).toBe(true);
    expect(await loadTowns()).toHaveLength(towns.length);
  });

  it('finds the towns along a real Lyon → Villefranche-sur-Saône trip', async () => {
    const towns = await loadTowns();
    const found = townsAlong(line(45.764, 4.836, 45.99, 4.719), towns).map((t) => t.name);
    expect(found[0]).toBe('Lyon');
    expect(found).toContain('Villefranche-sur-Saône');
    expect(found).not.toContain('Paris');
  });
});

describe('towns passed through', () => {
  const T = (name: string, lat: number, lon: number, population: number): Town => ({ name, lat, lon, population });

  it('keeps towns close to the route, sorted by population', () => {
    const route = line(45, 4, 45, 4.2);
    const towns = [
      T('Bourg', 45.003, 4.1, 2000), // ~330 m from the route
      T('Grande', 45.02, 4.05, 200_000), // ~2.2 km, within a large town's radius
      T('Loin', 45.05, 4.1, 3000), // ~5.5 km
      T('Petit', 45.02, 4.15, 1500), // ~2.2 km, too far for a small village
    ];
    expect(townsAlong(route, towns).map((t) => t.name)).toEqual(['Grande', 'Bourg']);
    expect(townRadius(1000)).toBeLessThan(townRadius(100_000));
    expect(townRadius(10_000_000)).toBe(6000);
  });

  it('nothing without a route or a list', () => {
    expect(townsAlong([], [T('A', 45, 4, 1000)])).toEqual([]);
    expect(townsAlong(line(45, 4, 45, 4.1), [])).toEqual([]);
  });

  it('a few labels at most, non-overlapping and within the frame', () => {
    const route = line(45, 4, 45.3, 4.4);
    const towns = Array.from({ length: 30 }, (_, i) => T(`Ville ${i}`, 45 + i * 0.01, 4 + i * 0.0133, 100_000 - i * 1000));
    const l = layoutRoute(route)!;
    const labels = pickLabels(towns, l.project, l.width, l.height, 4);
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.length).toBeLessThanOrEqual(4);
    for (const a of labels) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.x).toBeLessThan(l.width);
      for (const b of labels) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(10);
    }
    // The most populous comes first.
    expect(labels[0].name).toBe('Ville 0');
  });

  it('places towns in the same coordinate frame as the route', () => {
    const route = line(45, 4, 45, 4.2);
    const l = layoutRoute(route)!;
    expect(l.project(45, 4)).toEqual(l.start);
    expect(l.project(45, 4.2)).toEqual(l.end);
  });
});
