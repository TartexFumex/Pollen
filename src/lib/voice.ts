/* Pollen's voice (Web Speech API), beep and vibration. */
import { lang } from '../i18n';

const SPEECH_LANG = { fr: 'fr-FR', en: 'en-US' } as const;

/** A voice for the interface language, local voices first. */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  const full = SPEECH_LANG[lang];
  return (
    voices.find((v) => v.lang === full && v.localService) ??
    voices.find((v) => v.lang.replace('_', '-').startsWith(lang)) ??
    null
  );
}

/** Short phrases (fewer than 6 words) so as not to distract the driver. */
export function say(text: string): void {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = SPEECH_LANG[lang];
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch {
    /* speech synthesis unavailable */
  }
}

export function hush(): void {
  try {
    speechSynthesis.cancel();
  } catch {
    /* nothing to do */
  }
}

let audio: AudioContext | null = null;

/** Call from a user gesture (the Start button) to allow sound. */
export function unlockAudio(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    void audio?.resume();
  } catch {
    audio = null;
  }
}

export function beep(): void {
  if (!audio) return;
  const t0 = audio.currentTime;
  for (const start of [0, 0.22]) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'square';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + start);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + 0.15);
    o.connect(g).connect(audio.destination);
    o.start(t0 + start);
    o.stop(t0 + start + 0.16);
  }
}

export function buzz(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* nothing to do */
  }
}
