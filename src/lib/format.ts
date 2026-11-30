import { lang, locale } from '../i18n';
import type { Trip, Zone } from './types';

const formats = new Map<string, Intl.NumberFormat>();

function nf(digits: 0 | 1): Intl.NumberFormat {
  const key = `${locale()}/${digits}`;
  let f = formats.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
    formats.set(key, f);
  }
  return f;
}

/** One decimal, in the interface language: "1,5" in French, "1.5" in English. */
export const fmt1 = (n: number) => nf(1).format(n);
export const fmt0 = (n: number) => nf(0).format(n);

/** "45 s", "34 min", then "1 h 05" (French) or "1 h 5 min" (English). */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return lang === 'fr' ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${h} h ${m % 60} min`;
}

/** "21 h 04" in French; the browser's English clock otherwise ("9:04 PM", "21:04"). */
export function fmtClock(t: number): string {
  const d = new Date(t);
  if (lang === 'fr') return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
}

/** "dim. 29 nov." / "Sun, 29 Nov" */
export function fmtDay(t: number): string {
  return new Date(t).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

export function movingSecs(trip: Trip): number {
  return trip.secs.sur + trip.secs.attention + trip.secs.danger;
}

/** Share of time (0–100) in each zone, or null if the trip never got moving. */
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

/** Start of the current week (Monday, midnight). */
export function startOfWeek(now = Date.now()): number {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
}
