/* Proposition d'installer Pollen sur l'écran d'accueil.
 *
 * - Android / Chrome / Edge : le navigateur envoie `beforeinstallprompt`, qu'on garde de côté
 *   pour afficher la vraie fenêtre d'installation quand l'utilisateur touche « Installer ».
 * - iPhone / iPad : pas d'événement, on explique « Partager → Sur l'écran d'accueil ».
 * - Rien n'est proposé si l'appli tourne déjà installée, ou si l'utilisateur a dit « Plus tard »
 *   il y a moins de 30 jours.
 */
import { useSyncExternalStore } from 'react';

/** Événement non standard de Chromium (absent des types DOM). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export type InstallMode = 'hidden' | 'prompt' | 'ios';

export const DISMISS_KEY = 'pollen.install.dismissed';
export const DISMISS_DAYS = 30;

/** Vrai si la page tourne comme appli installée (écran d'accueil). */
export function isStandalone(win: Window = window): boolean {
  const nav = win.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof win.matchMedia !== 'function') return false;
  return ['standalone', 'fullscreen', 'minimal-ui'].some((m) => win.matchMedia(`(display-mode: ${m})`).matches);
}

/** Vrai sur iPhone, iPod et iPad (y compris l'iPad qui se présente comme un Mac). */
export function isIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

/** Vrai si l'utilisateur a refusé il y a moins de DISMISS_DAYS jours. */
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

/** Quoi proposer, d'après l'état du navigateur. */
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

/* ---------- État partagé (l'événement peut arriver avant l'affichage de React) ---------- */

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

/** À appeler une fois au démarrage, avant le rendu, pour ne pas rater `beforeinstallprompt`. */
export function listenForInstall(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    // Empêche la mini-barre automatique : on propose l'installation nous-mêmes, au bon endroit.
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

/** Ouvre la fenêtre d'installation du navigateur. Renvoie vrai si l'utilisateur a accepté. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  // Un événement ne peut servir qu'une fois.
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome === 'accepted';
}

/** « Plus tard » : on ne repropose pas avant DISMISS_DAYS jours. */
export function dismissInstall(now = Date.now()): void {
  dismissed = true;
  try {
    localStorage.setItem(DISMISS_KEY, String(now));
  } catch {
    /* stockage indisponible : masqué pour cette session seulement */
  }
  emit();
}

function subscribe(fn: () => void): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

/** Ce qu'il faut proposer en ce moment. */
export function getInstallMode(): InstallMode {
  return snapshot;
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, getInstallMode, () => 'hidden');
}

/** Pour les tests uniquement. */
export function resetInstallForTests(): void {
  deferred = null;
  installed = false;
  dismissed = false;
  snapshot = compute();
}
