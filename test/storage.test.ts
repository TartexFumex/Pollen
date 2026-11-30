import { beforeEach, describe, expect, it } from 'vitest';
import { addTrip, clearTrips, DEFAULT_SETTINGS, deleteTrip, restoreTrip, listTrips, loadSettings, saveSettings } from '../src/lib/storage';
import type { Trip } from '../src/lib/types';

function trip(start: number): Trip {
  return { start, end: start + 60_000, mode: 'demo', secs: { sur: 50, attention: 8, danger: 2 }, gapSum: 100, gapN: 50, maxSpeed: 90, events: [] };
}

describe('settings', () => {
  beforeEach(() => localStorage.clear());

  it('returns default settings on first launch', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    // A copy: modifying the result does not affect the defaults.
    loadSettings().calib.hfov = 10;
    expect(DEFAULT_SETTINGS.calib.hfov).toBe(69); // long-side field of view, main camera
  });

  it('restores saved settings', () => {
    const s = { ...DEFAULT_SETTINGS, name: 'Matthieu', demo: true, calibrated: true, calib: { ...DEFAULT_SETTINGS.calib, hfov: 72 } };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });

  it('fills an old saved record with new default values', () => {
    localStorage.setItem('pollen.settings', JSON.stringify({ name: 'Léa', calib: { height: 1.4 } }));
    const s = loadSettings();
    expect(s.name).toBe('Léa');
    expect(s.voice).toBe(true);
    expect(s.calib).toEqual({ ...DEFAULT_SETTINGS.calib, height: 1.4 });
  });

  it('falls back to defaults if the saved record is unreadable', () => {
    localStorage.setItem('pollen.settings', '{pas du json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('trip history', () => {
  beforeEach(async () => {
    await clearTrips();
  });

  it('saves trips and returns them newest first', async () => {
    const a = await addTrip(trip(1_000));
    const b = await addTrip(trip(3_000));
    await addTrip(trip(2_000));
    expect(a.id).toBeTypeOf('number');
    expect(b.id).not.toBe(a.id);
    const all = await listTrips();
    expect(all.map((t) => t.start)).toEqual([3_000, 2_000, 1_000]);
    expect(all[0]).toEqual(b);
  });

  it('clears the whole history', async () => {
    await addTrip(trip(1_000));
    await clearTrips();
    expect(await listTrips()).toEqual([]);
  });

  it('deletes a single trip', async () => {
    const a = await addTrip(trip(1_000));
    const b = await addTrip(trip(2_000));
    await deleteTrip(a.id!);
    expect(await listTrips()).toEqual([b]);
  });

  it('restores a deleted trip with the same id', async () => {
    await addTrip(trip(1_000));
    const b = await addTrip(trip(2_000));
    await deleteTrip(b.id!);
    await restoreTrip(b);
    const all = await listTrips();
    expect(all.map((t) => t.start)).toEqual([2_000, 1_000]);
    expect(all[0]).toEqual(b);
  });
});
