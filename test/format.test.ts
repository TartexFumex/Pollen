import { describe, expect, it } from 'vitest';
import { fmt0, fmt1, fmtClock, fmtDuration, meanGap, movingSecs, safePct, startOfWeek, zoneShares } from '../src/lib/format';
import type { Trip } from '../src/lib/types';

function trip(secs: Trip['secs'], extra: Partial<Trip> = {}): Trip {
  return { start: 0, end: 0, mode: 'demo', secs, gapSum: 0, gapN: 0, maxSpeed: 0, events: [], ...extra };
}

describe('formats', () => {
  it('écrit les nombres à la française', () => {
    expect(fmt1(1.5)).toBe('1,5');
    expect(fmt1(2)).toBe('2,0');
    expect(fmt0(86.4)).toBe('86');
  });

  it('écrit les durées en secondes, minutes puis heures', () => {
    expect(fmtDuration(-500)).toBe('0 s');
    expect(fmtDuration(45_000)).toBe('45 s');
    expect(fmtDuration(34 * 60_000)).toBe('34 min');
    expect(fmtDuration(65 * 60_000)).toBe('1 h 05');
  });

  it('écrit l’heure comme « 21 h 04 »', () => {
    expect(fmtClock(new Date(2026, 10, 29, 21, 4).getTime())).toBe('21 h 04');
    expect(fmtClock(new Date(2026, 10, 29, 8, 30).getTime())).toBe('8 h 30');
  });

  it('fait commencer la semaine le lundi à minuit', () => {
    // Dimanche 29 novembre 2026 → lundi 23 novembre.
    expect(startOfWeek(new Date(2026, 10, 29, 21, 4).getTime())).toBe(new Date(2026, 10, 23).getTime());
    // Un lundi reste sur lui-même.
    expect(startOfWeek(new Date(2026, 10, 23, 7, 0).getTime())).toBe(new Date(2026, 10, 23).getTime());
  });
});

describe('bilan d’un trajet', () => {
  it('répartit le temps roulé entre les trois zones', () => {
    const t = trip({ sur: 60, attention: 30, danger: 10 });
    expect(movingSecs(t)).toBe(100);
    expect(zoneShares(t)).toEqual({ sur: 60, attention: 30, danger: 10 });
    expect(safePct(t)).toBe(60);
  });

  it('ne donne pas de score à un trajet qui n’a pas roulé', () => {
    const t = trip({ sur: 0.4, attention: 0, danger: 0 });
    expect(zoneShares(t)).toBeNull();
    expect(safePct(t)).toBeNull();
  });

  it('calcule l’écart moyen seulement avec une voiture devant', () => {
    expect(meanGap(trip({ sur: 10, attention: 0, danger: 0 }))).toBeNull();
    expect(meanGap(trip({ sur: 10, attention: 0, danger: 0 }, { gapSum: 25, gapN: 10 }))).toBe(2.5);
  });
});
