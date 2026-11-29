import type { Trip, Zone } from './types';

const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const fmt1 = (n: number) => nf1.format(n);
export const fmt0 = (n: number) => nf0.format(n);

/** « 34 min », « 1 h 05 », « 45 s » */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** « 21 h 04 » */
export function fmtClock(t: number): string {
  const d = new Date(t);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
}

/** « dim. 29 nov. » */
export function fmtDay(t: number): string {
  return new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function movingSecs(trip: Trip): number {
  return trip.secs.sur + trip.secs.attention + trip.secs.danger;
}

/** Part du temps (0–100) dans chaque zone, ou null si le trajet n'a pas roulé. */
export function zoneShares(trip: Trip): Record<Zone, number> | null {
  const total = movingSecs(trip);
  if (total < 1) return null;
  return {
    sur: (trip.secs.sur / total) * 100,
    attention: (trip.secs.attention / total) * 100,
    danger: (trip.secs.danger / total) * 100,
  };
}

export function safePct(trip: Trip): number | null {
  const s = zoneShares(trip);
  return s ? Math.round(s.sur) : null;
}

export function meanGap(trip: Trip): number | null {
  return trip.gapN > 0 ? trip.gapSum / trip.gapN : null;
}

export function zoneColor(z: Zone | 'dodo'): string {
  return z === 'danger' ? 'var(--danger)' : z === 'attention' ? 'var(--warn)' : 'var(--safe)';
}

/** Début de la semaine courante (lundi 0 h). */
export function startOfWeek(now = Date.now()): number {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
}
