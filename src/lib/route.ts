/* GPS route of the trip, colored by safe-distance zone.

   Compact storage: a single flat array of integers
   [lat·1e5, lon·1e5, code, lat·1e5, lon·1e5, code, …]
   (1e-5 degree ≈ 1 m, plenty for a map).
   A point's code describes the segment leading to it: the worst zone seen
   since the previous point, so that a short stretch in the red stays visible.
   At most one point is kept every MIN_STEP meters, and the route is
   reduced to MAX_POINTS points at most (≈ 50 KB for a very long trip). */
import { locale } from '../i18n';
import type { Zone } from './types';

/** 0: stopped or no signal, 1: safe, 2: caution, 3: danger (in order of severity). */
export type RouteCode = 0 | 1 | 2 | 3;
export type RouteZone = Zone | 'arret';

export const ROUTE_ZONES: RouteZone[] = ['arret', 'sur', 'attention', 'danger'];
export const MIN_STEP = 15;
export const MAX_POINTS = 2000;
/** GPS accuracy beyond which a point is ignored, in meters. */
export const MAX_ACCURACY = 50;

export interface RoutePoint {
  lat: number;
  lon: number;
  zone: RouteZone;
}

export function zoneCode(z: string): RouteCode {
  return z === 'danger' ? 3 : z === 'attention' ? 2 : z === 'sur' ? 1 : 0;
}

/** Distance in meters between two positions (haversine formula). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function decodeRoute(route: number[] | undefined): RoutePoint[] {
  if (!route) return [];
  const pts: RoutePoint[] = [];
  for (let i = 0; i + 2 < route.length; i += 3) {
    pts.push({ lat: route[i] / 1e5, lon: route[i + 1] / 1e5, zone: ROUTE_ZONES[route[i + 2]] ?? 'arret' });
  }
  return pts;
}

/** Records the route during the trip. */
export class RouteRecorder {
  private data: number[] = [];
  private lastLat = 0;
  private lastLon = 0;
  private worst: RouteCode = 0;

  constructor(private maxPoints = MAX_POINTS) {}

  get length(): number {
    return this.data.length / 3;
  }

  /** Current zone, called on every frame: keeps the worst one since the last point. */
  mark(code: RouteCode): void {
    if (code > this.worst) this.worst = code;
  }

  /** New GPS position. Returns true if the point was kept. */
  add(lat: number, lon: number, accuracy = 0): boolean {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || accuracy > MAX_ACCURACY) return false;
    if (this.length > 0 && distanceM(this.lastLat, this.lastLon, lat, lon) < MIN_STEP) return false;
    this.data.push(Math.round(lat * 1e5), Math.round(lon * 1e5), this.length === 0 ? 0 : this.worst);
    this.lastLat = lat;
    this.lastLon = lon;
    this.worst = 0;
    if (this.length > this.maxPoints) this.halve();
    return true;
  }

  /** Keeps every other point; the merged segment takes the worse of the two zones. */
  private halve(): void {
    const d = this.data;
    const n = this.length;
    const out: number[] = [d[0], d[1], d[2]];
    for (let i = 2; i < n; i += 2) {
      out.push(d[i * 3], d[i * 3 + 1], Math.max(d[i * 3 + 2], d[i * 3 - 1]));
    }
    // Always keep the finish.
    if ((n - 1) % 2 === 1) out.push(d[(n - 1) * 3], d[(n - 1) * 3 + 1], d[(n - 1) * 3 + 2]);
    this.data = out;
  }

  /** The route to save with the trip, or undefined if there is nothing to draw. */
  result(): number[] | undefined {
    return this.length >= 2 ? [...this.data] : undefined;
  }
}

/** Total length and length per zone, in meters. */
export function routeStats(pts: RoutePoint[]): { total: number; byZone: Record<RouteZone, number> } {
  const byZone: Record<RouteZone, number> = { arret: 0, sur: 0, attention: 0, danger: 0 };
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = distanceM(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    byZone[pts[i].zone] += d;
    total += d;
  }
  return { total, byZone };
}

export interface RouteRun {
  zone: RouteZone;
  /** SVG points "x,y x,y …". */
  points: string;
}

export interface RouteLayout {
  width: number;
  height: number;
  runs: RouteRun[];
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** Scale bar: length in meters and in SVG units. */
  scale: { meters: number; px: number };
  /** SVG position of any place, in the same frame as the route. */
  project: (lat: number, lon: number) => { x: number; y: number };
}

const NICE = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000];

/** Projects the route into a width × height frame (equirectangular projection, north up)
 *  and splits it into runs of the same zone. */
export function layoutRoute(pts: RoutePoint[], width = 340, height = 220, pad = 22): RouteLayout | null {
  // Free strip at the bottom for the scale bar.
  const padBottom = pad + 14;
  if (pts.length < 2) return null;
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  const xs = pts.map((p) => p.lon * kx);
  const ys = pts.map((p) => -p.lat * ky);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  // At least 200 m wide, so a tiny trip is not zoomed in too far.
  const span = Math.max(spanX / (width - 2 * pad), spanY / (height - pad - padBottom), 200 / (width - 2 * pad));
  const s = 1 / span;
  const ox = (width - spanX * s) / 2;
  const oy = pad + (height - pad - padBottom - spanY * s) / 2;
  const P = (i: number) => ({ x: round1(ox + (xs[i] - minX) * s), y: round1(oy + (ys[i] - minY) * s) });

  const runs: RouteRun[] = [];
  let cur: RouteRun | null = null;
  let prev = P(0);
  for (let i = 1; i < pts.length; i++) {
    const p = P(i);
    if (!cur || cur.zone !== pts[i].zone) {
      cur = { zone: pts[i].zone, points: `${prev.x},${prev.y}` };
      runs.push(cur);
    }
    cur.points += ` ${p.x},${p.y}`;
    prev = p;
  }

  const maxM = (width * 0.3) / s;
  const meters = [...NICE].reverse().find((m) => m <= maxM) ?? NICE[0];
  const project = (lat: number, lon: number) => ({ x: round1(ox + (lon * kx - minX) * s), y: round1(oy + (-lat * ky - minY) * s) });
  return { width, height, runs, start: P(0), end: P(pts.length - 1), scale: { meters, px: round1(meters * s) }, project };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** "450 m", "12,4 km" (French) or "12.4 km" (English), "120 km" */
export function fmtDistance(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  return km < 100 ? `${km.toLocaleString(locale(), { maximumFractionDigits: 1 })} km` : `${Math.round(km)} km`;
}
