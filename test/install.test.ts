import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DISMISS_DAYS,
  DISMISS_KEY,
  dismissInstall,
  getInstallMode,
  installMode,
  isIos,
  isStandalone,
  listenForInstall,
  promptInstall,
  recentlyDismissed,
  resetInstallForTests,
} from '../src/lib/install';

const DAY = 24 * 3600 * 1000;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

function fakeWindow(modes: string[], standalone?: boolean): Window {
  return {
    navigator: { standalone },
    matchMedia: (q: string) => ({ matches: modes.some((m) => q.includes(m)) }),
  } as unknown as Window;
}

/** Faux `beforeinstallprompt` dont on choisit la réponse de l'utilisateur. */
function fireInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  };
  e.prompt = vi.fn(() => Promise.resolve());
  e.userChoice = Promise.resolve({ outcome });
  window.dispatchEvent(e);
  return e;
}

describe('détection de la plateforme', () => {
  it('reconnaît iPhone et iPad, y compris l’iPad qui se dit Mac', () => {
    expect(isIos(IPHONE)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 5)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 0)).toBe(false);
    expect(isIos(ANDROID)).toBe(false);
  });

  it('sait si l’appli tourne déjà installée', () => {
    expect(isStandalone(fakeWindow([]))).toBe(false);
    expect(isStandalone(fakeWindow(['standalone']))).toBe(true);
    expect(isStandalone(fakeWindow(['fullscreen']))).toBe(true);
    expect(isStandalone(fakeWindow([], true))).toBe(true);
  });
});

describe('choix de ce qu’on propose', () => {
  const base = { standalone: false, dismissed: false, installed: false, hasPrompt: false, ios: false };

  it('propose le bouton Installer quand le navigateur le permet', () => {
    expect(installMode({ ...base, hasPrompt: true })).toBe('prompt');
  });

  it('explique la marche à suivre sur iPhone', () => {
    expect(installMode({ ...base, ios: true })).toBe('ios');
  });

  it('ne propose rien si déjà installée, refusée ou impossible', () => {
    expect(installMode(base)).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, standalone: true })).toBe('hidden');
    expect(installMode({ ...base, ios: true, standalone: true })).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, installed: true })).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, dismissed: true })).toBe('hidden');
  });
});

describe('« Plus tard »', () => {
  beforeEach(() => localStorage.clear());

  it(`masque la proposition pendant ${DISMISS_DAYS} jours`, () => {
    const now = Date.UTC(2026, 10, 29);
    expect(recentlyDismissed(now)).toBe(false);
    dismissInstall(now);
    expect(localStorage.getItem(DISMISS_KEY)).toBe(String(now));
    expect(recentlyDismissed(now + (DISMISS_DAYS - 1) * DAY)).toBe(true);
    expect(recentlyDismissed(now + (DISMISS_DAYS + 1) * DAY)).toBe(false);
  });

  it('ignore une valeur illisible', () => {
    localStorage.setItem(DISMISS_KEY, 'n’importe quoi');
    expect(recentlyDismissed()).toBe(false);
  });
});

describe('événements du navigateur', () => {
  beforeEach(() => {
    localStorage.clear();
    listenForInstall();
    resetInstallForTests();
  });
  afterEach(() => resetInstallForTests());

  it('garde l’événement, bloque la mini-barre et ouvre la fenêtre à la demande', async () => {
    expect(getInstallMode()).toBe('hidden');
    const e = fireInstallPrompt('accepted');
    expect(e.defaultPrevented).toBe(true);
    expect(getInstallMode()).toBe('prompt');
    await expect(promptInstall()).resolves.toBe(true);
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(getInstallMode()).toBe('hidden');
  });

  it('un refus dans la fenêtre du navigateur ne réutilise pas l’événement', async () => {
    fireInstallPrompt('dismissed');
    await expect(promptInstall()).resolves.toBe(false);
    expect(getInstallMode()).toBe('hidden');
    await expect(promptInstall()).resolves.toBe(false);
  });

  it('se masque dès que l’appli est installée', () => {
    fireInstallPrompt('accepted');
    window.dispatchEvent(new Event('appinstalled'));
    expect(getInstallMode()).toBe('hidden');
  });

  it('se masque après « Plus tard »', () => {
    fireInstallPrompt('accepted');
    dismissInstall();
    expect(getInstallMode()).toBe('hidden');
  });
});
