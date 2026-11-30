import { afterEach, describe, expect, it } from 'vitest';
import { detectLang, lang, locale, resolveLang, setLang, t } from '../src/i18n';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { fmt1, fmtClock, fmtDuration } from '../src/lib/format';
import { pollenSvg } from '../src/lib/pollenSvg';
import { fmtDistance } from '../src/lib/route';
import { DEFAULT_SETTINGS, loadSettings } from '../src/lib/storage';

afterEach(() => setLang('fr'));

/** Every key path of a dictionary, to compare both languages. */
function keys(o: object, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('language detection', () => {
  it('takes the first French or English entry of the browser languages', () => {
    expect(detectLang(['fr-FR', 'en-US'])).toBe('fr');
    expect(detectLang(['fr-CA'])).toBe('fr');
    expect(detectLang(['en-GB', 'fr'])).toBe('en');
    expect(detectLang(['de-DE', 'fr-FR', 'en'])).toBe('fr');
    expect(detectLang(['EN-us'])).toBe('en');
  });

  it('falls back to English for other languages', () => {
    expect(detectLang(['de-DE', 'es'])).toBe('en');
    expect(detectLang([])).toBe('en');
  });

  it('lets the Settings choice win over the browser', () => {
    expect(resolveLang('fr', ['en-US'])).toBe('fr');
    expect(resolveLang('en', ['fr-FR'])).toBe('en');
    expect(resolveLang('auto', ['fr-FR'])).toBe('fr');
    expect(resolveLang(undefined, ['en-US'])).toBe('en');
  });

  it('follows the browser by default, including for settings saved before languages existed', () => {
    expect(DEFAULT_SETTINGS.lang).toBe('auto');
    localStorage.setItem('pollen.settings', JSON.stringify({ name: 'Léa' }));
    expect(loadSettings().lang).toBe('auto');
    localStorage.clear();
  });
});

describe('dictionaries', () => {
  it('have the same keys in French and English', () => {
    expect(keys(en)).toEqual(keys(fr));
  });

  it('switch the live dictionary and the page language', () => {
    setLang('en');
    expect(lang).toBe('en');
    expect(t.tabs.settings).toBe('Settings');
    expect(document.documentElement.lang).toBe('en');
    setLang('fr');
    expect(t.tabs.settings).toBe('Réglages');
    expect(document.documentElement.lang).toBe('fr');
  });

  it('pluralize in each language', () => {
    expect(fr.settings.tripCount(0)).toMatch(/^0 trajet enregistré/);
    expect(fr.settings.tripCount(2)).toMatch(/^2 trajets enregistrés/);
    expect(en.settings.tripCount(0)).toMatch(/^0 trips saved/);
    expect(en.settings.tripCount(1)).toMatch(/^1 trip saved/);
    expect(en.trips.stings(1)).toBe('1 sting');
    expect(fr.common.pct(86)).toBe('86 %');
    expect(en.common.pct(86)).toBe('86%');
  });
});

describe('formats in English', () => {
  it('use a decimal point and English units', () => {
    setLang('en');
    expect(locale()).toMatch(/^en/);
    expect(fmt1(1.5)).toBe('1.5');
    expect(fmtDistance(12_400)).toBe('12.4 km');
    expect(fmtDuration(65 * 60_000)).toBe('1 h 5 min');
    expect(fmtClock(new Date(2026, 10, 29, 21, 4).getTime())).toMatch(/^(9:04\sPM|21:04)$/i);
  });

  it('label Pollen in the interface language', () => {
    setLang('en');
    expect(pollenSvg('danger')).toContain('aria-label="Pollen is showing its stinger"');
    setLang('fr');
    expect(pollenSvg('danger')).toContain('aria-label="Pollen sort son dard"');
  });
});
