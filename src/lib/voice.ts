/* Voix de Pollen (Web Speech API), bip et vibration. */

let frVoice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices();
  frVoice = voices.find((v) => v.lang === 'fr-FR' && v.localService) ?? voices.find((v) => v.lang.startsWith('fr')) ?? null;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

/** Phrases courtes (moins de 6 mots) pour ne pas distraire. */
export function say(text: string): void {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    if (frVoice) u.voice = frVoice;
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch {
    /* synthèse indisponible */
  }
}

export function hush(): void {
  try {
    speechSynthesis.cancel();
  } catch {
    /* rien */
  }
}

let audio: AudioContext | null = null;

/** À appeler depuis un geste (bouton Démarrer) pour autoriser le son. */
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
    /* rien */
  }
}
