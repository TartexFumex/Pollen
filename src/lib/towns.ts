/* Towns passed through, looked up offline in a bundled list
   (French towns with at least 1,000 inhabitants, GeoNames data, CC BY 4.0).
   The list (~110 KB compressed) is only loaded when a map is opened. */
import type { RoutePoint } from './route';

export interface Town {
  name: string;
  lat: number;
  lon: number;
  population: number;
}

/** Decodes the compact format [name, lat·1e3, lon·1e3, population/100, …]. */
export function decodeTowns(raw: (string | number)[]): Town[] {
  const out: Town[] = [];
  for (let i = 0; i + 3 < raw.length; i += 4) {
    out.push({
      name: String(raw[i]),
      lat: Number(raw[i + 1]) / 1e3,
      lon: Number(raw[i + 2]) / 1e3,
      population: Number(raw[i + 3]) * 100,
    });
  }
  return out;
}

let cache: Promise<Town[]> | null = null;

/** Town list, loaded once and on demand. */
export function loadTowns(): Promise<Town[]> {
  if (!cache) {
    cache = import('../data/towns-fr.json')
      .then((m) => decodeTowns((m.default ?? m) as (string | number)[]))
      .catch(() => {
        cache = null;
        return [];
      });
  }
  return cache;
}

/** Radius (m) within which we count as passing through the town: larger for a big town. */
export function townRadius(population: number): number {
  return Math.min(6000, 600 + 12 * Math.sqrt(population));
}

/** Towns the track passes through or near, from most to least populated. */
export function townsAlong(pts: RoutePoint[], towns: Town[]): Town[] {
  if (pts.length < 2 || towns.length === 0) return [];
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  const xy = pts.map((p) => [p.lon * kx, p.lat * ky] as const);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of xy) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const M = 6000;
  const found: Town[] = [];
  for (const t of towns) {
    const tx = t.lon * kx;
    const ty = t.lat * ky;
    if (tx < minX - M || tx > maxX + M || ty < minY - M || ty > maxY + M) continue;
    const r = townRadius(t.population);
    const r2 = r * r;
    for (let i = 1; i < xy.length; i++) {
      if (segDist2(tx, ty, xy[i - 1], xy[i]) <= r2) {
        found.push(t);
        break;
      }
    }
  }
  return found.sort((a, b) => b.population - a.population);
}

function segDist2(px: number, py: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)) : 0;
  const ex = a[0] + t * dx - px;
  const ey = a[1] + t * dy - py;
  return ex * ex + ey * ey;
}

export interface TownLabel {
  name: string;
  x: number;
  y: number;
  /** Text to the right (start) or left (end) of the point. */
  anchor: 'start' | 'end';
}

/** Keeps a few notable towns, without overlapping labels. */
export function pickLabels(
  towns: Town[],
  project: (lat: number, lon: number) => { x: number; y: number },
  width: number,
  height: number,
  max = 4,
): TownLabel[] {
  const labels: TownLabel[] = [];
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  for (const t of towns) {
    if (labels.length >= max) break;
    const { x, y } = project(t.lat, t.lon);
    if (x < 6 || x > width - 6 || y < 12 || y > height - 30) continue;
    const w = t.name.length * 6.2 + 4;
    const anchor = x + 8 + w > width - 4 ? 'end' : 'start';
    const box = anchor === 'start' ? { x0: x - 4, x1: x + 8 + w, y0: y - 9, y1: y + 7 } : { x0: x - 8 - w, x1: x + 4, y0: y - 9, y1: y + 7 };
    if (boxes.some((b) => box.x0 < b.x1 + 6 && box.x1 > b.x0 - 6 && box.y0 < b.y1 + 4 && box.y1 > b.y0 - 4)) continue;
    boxes.push(box);
    labels.push({ name: t.name, x, y, anchor });
  }
  return labels;
}
