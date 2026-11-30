/* Tracé GPS du trajet, coloré par zone de distance de sécurité.

   Stockage compact : un seul tableau plat de nombres entiers
   [lat·1e5, lon·1e5, code, lat·1e5, lon·1e5, code, …]
   (1e-5 degré ≈ 1 m, largement assez pour une carte).
   Le code d'un point décrit le tronçon qui y arrive : c'est la pire zone vue
   depuis le point précédent, pour qu'un court passage en rouge reste visible.
   Un point est gardé tous les MIN_STEP mètres au plus, et le tracé est
   ramené à MAX_POINTS points au maximum (≈ 50 Ko pour un très long trajet). */
import type { Zone } from './types';

/** 0 : à l'arrêt ou sans signal, 1 : sûr, 2 : attention, 3 : danger (ordre de gravité). */
export type RouteCode = 0 | 1 | 2 | 3;
export type RouteZone = Zone | 'arret';

export const ROUTE_ZONES: RouteZone[] = ['arret', 'sur', 'attention', 'danger'];
export const MIN_STEP = 15;
export const MAX_POINTS = 2000;
/** Précision GPS au-delà de laquelle un point est ignoré, en mètres. */
export const MAX_ACCURACY = 50;

export interface RoutePoint {
  lat: number;
  lon: number;
  zone: RouteZone;
}

export function zoneCode(z: string): RouteCode {
  return z === 'danger' ? 3 : z === 'attention' ? 2 : z === 'sur' ? 1 : 0;
}

/** Distance en mètres entre deux positions (formule de haversine). */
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

/** Enregistre le tracé pendant le trajet. */
export class RouteRecorder {
  private data: number[] = [];
  private lastLat = 0;
  private lastLon = 0;
  private worst: RouteCode = 0;

  constructor(private maxPoints = MAX_POINTS) {}

  get length(): number {
    return this.data.length / 3;
  }

  /** Zone en cours, appelée à chaque image : on retient la pire depuis le dernier point. */
  mark(code: RouteCode): void {
    if (code > this.worst) this.worst = code;
  }

  /** Nouvelle position GPS. Renvoie true si le point a été gardé. */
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

  /** Garde un point sur deux ; le tronçon fusionné prend la pire des deux zones. */
  private halve(): void {
    const d = this.data;
    const n = this.length;
    const out: number[] = [d[0], d[1], d[2]];
    for (let i = 2; i < n; i += 2) {
      out.push(d[i * 3], d[i * 3 + 1], Math.max(d[i * 3 + 2], d[i * 3 - 1]));
    }
    // Toujours garder l'arrivée.
    if ((n - 1) % 2 === 1) out.push(d[(n - 1) * 3], d[(n - 1) * 3 + 1], d[(n - 1) * 3 + 2]);
    this.data = out;
  }

  /** Le tracé à enregistrer avec le trajet, ou undefined s'il n'y a pas de quoi dessiner. */
  result(): number[] | undefined {
    return this.length >= 2 ? [...this.data] : undefined;
  }
}

/** Longueur totale et par zone, en mètres. */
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
  /** Points SVG « x,y x,y … ». */
  points: string;
}

export interface RouteLayout {
  width: number;
  height: number;
  runs: RouteRun[];
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** Barre d'échelle : longueur en mètres et en unités SVG. */
  scale: { meters: number; px: number };
  /** Position SVG d'un lieu quelconque, dans le même repère que le tracé. */
  project: (lat: number, lon: number) => { x: number; y: number };
}

const NICE = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000];

/** Projette le tracé dans un cadre width × height (projection équirectangulaire, nord en haut),
 *  et le découpe en tronçons de même zone. */
export function layoutRoute(pts: RoutePoint[], width = 340, height = 220, pad = 22): RouteLayout | null {
  // Bande libre en bas pour la barre d'échelle.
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
  // Au moins 200 m de large, pour ne pas zoomer à l'excès sur un trajet minuscule.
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

/** « 450 m », « 12,4 km », « 120 km » */
export function fmtDistance(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  const km = m / 1000;
  return km < 100 ? `${km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km` : `${Math.round(km)} km`;
}
