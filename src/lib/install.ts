/* Offer to install Pollen on the home screen.
 *
 * - Android / Chrome / Edge: the browser fires `beforeinstallprompt`, which we keep aside
 *   to show the real install dialog when the user taps "Install".
 * - iPhone / iPad: no event, so we explain "Share → Add to Home Screen".
 * - Nothing is offered if the app is already running installed, or if the user said "Later"
 *   less than 30 days ago.
 */
import { useSyncExternalStore } from 'react';

/** Non-standard Chromium event (missing from the DOM types). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export type InstallMode = 'hidden' | 'prompt' | 'ios';

export const DISMISS_KEY = 'pollen.install.dismissed';
export const DISMISS_DAYS = 30;

/** True if the page is running as an installed app (home screen). */
export function isStandalone(win: Window = window): boolean {
  const nav = win.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof win.matchMedia !== 'function') return false;
  return ['standalone', 'fullscreen', 'minimal-ui'].some((m) => win.matchMedia(`(display-mode: ${m})`).matches);
}

/** True on iPhone, iPod and iPad (including iPads that identify as a Mac). */
export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** True if the user declined less than DISMISS_DAYS days ago. */
export function recentlyDismissed(now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && now - at < DISMISS_DAYS * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

/** What to offer, based on the browser state. */
export function installMode(opts: {
  standalone: boolean;
  dismissed: boolean;
  installed: boolean;
  hasPrompt: boolean;
  ios: boolean;
}): InstallMode {
  if (opts.standalone || opts.installed || opts.dismissed) return 'hidden';
  if (opts.hasPrompt) return 'prompt';
  if (opts.ios) return 'ios';
  return 'hidden';
}

/* ---------- Shared state (the event may arrive before React renders) ---------- */

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissed = false;
let listening = false;
let snapshot: InstallMode = 'hidden';
const subscribers = new Set<() => void>();

function compute(): InstallMode {
  return installMode({
    standalone: isStandalone(),
    dismissed: dismissed || recentlyDismissed(),
    installed,
    hasPrompt: deferred !== null,
    ios: isIos(navigator.userAgent, navigator.maxTouchPoints),
  });
}

function emit(): void {
  snapshot = compute();
  subscribers.forEach((fn) => fn());
}

/** Call once at startup, before rendering, so `beforeinstallprompt` isn't missed. */
export function listenForInstall(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    // Prevent the automatic mini-infobar: we offer installation ourselves, in the right place.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
  snapshot = compute();
}

/** Opens the browser's install dialog. Returns true if the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  // An event can only be used once.
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome === 'accepted';
}

/** "Later": don't offer again for DISMISS_DAYS days. */
export function dismissInstall(now = Date.now()): void {
  dismissed = true;
  try {
    localStorage.setItem(DISMISS_KEY, String(now));
  } catch {
    /* storage unavailable: hidden for this session only */
  }
  emit();
}

function subscribe(fn: () => void): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

/** What to offer right now. */
export function getInstallMode(): InstallMode {
  return snapshot;
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, getInstallMode, () => 'hidden');
}

/** For tests only. */
export function resetInstallForTests(): void {
  deferred = null;
  installed = false;
  dismissed = false;
  snapshot = compute();
}
