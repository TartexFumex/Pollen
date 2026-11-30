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

/** Fake `beforeinstallprompt` with a chosen user response. */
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

describe('platform detection', () => {
  it('recognizes iPhone and iPad, including an iPad that reports as a Mac', () => {
    expect(isIos(IPHONE)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 5)).toBe(true);
    expect(isIos(IPAD_AS_MAC, 0)).toBe(false);
    expect(isIos(ANDROID)).toBe(false);
  });

  it('knows whether the app is already running installed', () => {
    expect(isStandalone(fakeWindow([]))).toBe(false);
    expect(isStandalone(fakeWindow(['standalone']))).toBe(true);
    expect(isStandalone(fakeWindow(['fullscreen']))).toBe(true);
    expect(isStandalone(fakeWindow([], true))).toBe(true);
  });
});

describe('choosing what to offer', () => {
  const base = { standalone: false, dismissed: false, installed: false, hasPrompt: false, ios: false };

  it('offers the Install button when the browser allows it', () => {
    expect(installMode({ ...base, hasPrompt: true })).toBe('prompt');
  });

  it('explains the steps on iPhone', () => {
    expect(installMode({ ...base, ios: true })).toBe('ios');
  });

  it('offers nothing if already installed, dismissed or unavailable', () => {
    expect(installMode(base)).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, standalone: true })).toBe('hidden');
    expect(installMode({ ...base, ios: true, standalone: true })).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, installed: true })).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, dismissed: true })).toBe('hidden');
  });
});

describe('“Later”', () => {
  beforeEach(() => localStorage.clear());

  it(`hides the offer for ${DISMISS_DAYS} days`, () => {
    const now = Date.UTC(2026, 10, 29);
    expect(recentlyDismissed(now)).toBe(false);
    dismissInstall(now);
    expect(localStorage.getItem(DISMISS_KEY)).toBe(String(now));
    expect(recentlyDismissed(now + (DISMISS_DAYS - 1) * DAY)).toBe(true);
    expect(recentlyDismissed(now + (DISMISS_DAYS + 1) * DAY)).toBe(false);
  });

  it('ignores an unreadable value', () => {
    localStorage.setItem(DISMISS_KEY, 'n’importe quoi');
    expect(recentlyDismissed()).toBe(false);
  });
});

describe('browser events', () => {
  beforeEach(() => {
    localStorage.clear();
    listenForInstall();
    resetInstallForTests();
  });
  afterEach(() => resetInstallForTests());

  it('keeps the event, blocks the mini-infobar and opens the prompt on demand', async () => {
    expect(getInstallMode()).toBe('hidden');
    const e = fireInstallPrompt('accepted');
    expect(e.defaultPrevented).toBe(true);
    expect(getInstallMode()).toBe('prompt');
    await expect(promptInstall()).resolves.toBe(true);
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(getInstallMode()).toBe('hidden');
  });

  it('a refusal in the browser prompt does not reuse the event', async () => {
    fireInstallPrompt('dismissed');
    await expect(promptInstall()).resolves.toBe(false);
    expect(getInstallMode()).toBe('hidden');
    await expect(promptInstall()).resolves.toBe(false);
  });

  it('hides as soon as the app is installed', () => {
    fireInstallPrompt('accepted');
    window.dispatchEvent(new Event('appinstalled'));
    expect(getInstallMode()).toBe('hidden');
  });

  it('hides after “Later”', () => {
    fireInstallPrompt('accepted');
    dismissInstall();
    expect(getInstallMode()).toBe('hidden');
  });
});
