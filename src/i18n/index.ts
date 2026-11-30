/* Interface language: French or English.
   `t` is a live binding: modules that import it always see the current dictionary,
   so the app only needs to re-render after `setLang`. Everything is bundled (works offline). */
import { en } from './en';
import { fr, type Messages } from './fr';

export type Lang = 'fr' | 'en';
/** User choice in Settings: follow the browser, or a fixed language. */
export type LangSetting = 'auto' | Lang;

export const LANGS: Lang[] = ['fr', 'en'];
const DICTS: Record<Lang, Messages> = { fr, en };

export let lang: Lang = 'fr';
export let t: Messages = fr;

/** First French or English entry in the browser's preferred languages; English otherwise. */
export function detectLang(langs?: readonly string[]): Lang {
  const list = langs ?? browserLangs();
  for (const l of list) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === 'fr' || p === 'en') return p;
  }
  return 'en';
}

export function resolveLang(setting: LangSetting | undefined, langs?: readonly string[]): Lang {
  return setting === 'fr' || setting === 'en' ? setting : detectLang(langs);
}

export function setLang(l: Lang): void {
  lang = l;
  t = DICTS[l];
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

/** Locale for numbers and dates: fr-FR, or the browser's English variant (en-US, en-GB…). */
export function locale(): string {
  if (lang === 'fr') return 'fr-FR';
  return browserLangs().find((l) => /^en-[a-z]{2}$/i.test(l)) ?? 'en-GB';
}

function browserLangs(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
}
