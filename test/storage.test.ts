import { beforeEach, describe, expect, it } from 'vitest';
import { addTrip, clearTrips, DEFAULT_SETTINGS, deleteTrip, restoreTrip, listTrips, loadSettings, saveSettings } from '../src/lib/storage';
import type { Trip } from '../src/lib/types';

function trip(start: number): Trip {
  return { start, end: start + 60_000, mode: 'demo', secs: { sur: 50, attention: 8, danger: 2 }, gapSum: 100, gapN: 50, maxSpeed: 90, events: [] };
}

describe('réglages', () => {
  beforeEach(() => localStorage.clear());

  it('donne les réglages par défaut au premier lancement', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    // Une copie : modifier le résultat ne touche pas aux valeurs par défaut.
    loadSettings().calib.hfov = 10;
    expect(DEFAULT_SETTINGS.calib.hfov).toBe(69); // champ sur le grand côté, caméra principale
  });

  it('retrouve les réglages enregistrés', () => {
    const s = { ...DEFAULT_SETTINGS, name: 'Matthieu', demo: true, calibrated: true, calib: { ...DEFAULT_SETTINGS.calib, hfov: 72 } };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });

  it('complète un ancien enregistrement avec les nouvelles valeurs par défaut', () => {
    localStorage.setItem('pollen.settings', JSON.stringify({ name: 'Léa', calib: { height: 1.4 } }));
    const s = loadSettings();
    expect(s.name).toBe('Léa');
    expect(s.voice).toBe(true);
    expect(s.calib).toEqual({ ...DEFAULT_SETTINGS.calib, height: 1.4 });
  });

  it('repart des valeurs par défaut si l’enregistrement est illisible', () => {
    localStorage.setItem('pollen.settings', '{pas du json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('historique des trajets', () => {
  beforeEach(async () => {
    await clearTrips();
  });

  it('enregistre les trajets et les rend du plus récent au plus ancien', async () => {
    const a = await addTrip(trip(1_000));
    const b = await addTrip(trip(3_000));
    await addTrip(trip(2_000));
    expect(a.id).toBeTypeOf('number');
    expect(b.id).not.toBe(a.id);
    const all = await listTrips();
    expect(all.map((t) => t.start)).toEqual([3_000, 2_000, 1_000]);
    expect(all[0]).toEqual(b);
  });

  it('efface tout l’historique', async () => {
    await addTrip(trip(1_000));
    await clearTrips();
    expect(await listTrips()).toEqual([]);
  });

  it('supprime un seul trajet', async () => {
    const a = await addTrip(trip(1_000));
    const b = await addTrip(trip(2_000));
    await deleteTrip(a.id!);
    expect(await listTrips()).toEqual([b]);
  });

  it('remet un trajet supprimé avec le même identifiant', async () => {
    await addTrip(trip(1_000));
    const b = await addTrip(trip(2_000));
    await deleteTrip(b.id!);
    await restoreTrip(b);
    const all = await listTrips();
    expect(all.map((t) => t.start)).toEqual([2_000, 1_000]);
    expect(all[0]).toEqual(b);
  });
});
