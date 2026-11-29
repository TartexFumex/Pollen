/* Auto-calibrage en roulant.
   Pour une voiture posée sur la route à la distance Z, vue par une focale f :
     largeur à l'image   w     = f · L / Z        (L ≈ 1,8 m)
     écart sous l'horizon below = f · h / Z        (h = hauteur du téléphone)
   donc below / w = h / L : la focale et la distance disparaissent. Chaque voiture suivie donne
   une mesure de h ; la médiane de centaines de mesures lisse les écarts de largeur entre modèles. */
import type { Detection } from './detector';

export const CAR_WIDTH = 1.8;

export interface LearnedCalib {
  height: number | null;
  lane: number | null;
  /** 0 → 1 : avancement de l'apprentissage. */
  progress: number;
  converged: boolean;
  samples: number;
}

interface Sample {
  h: number;
  cx: number;
  w: number;
}

const MIN_SAMPLES = 80;
const MAX_SAMPLES = 800;
const MIN_GAP_MS = 150;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
}

export class AutoCalibrator {
  private samples: Sample[] = [];
  private lastT = -Infinity;

  /**
   * Ajoute la voiture de devant. `horizonY` est l'horizon (px) à l'abscisse de la voiture,
   * donné par les capteurs d'inclinaison. À n'appeler qu'en roulant (au moins 20 km/h).
   */
  add(d: Detection, W: number, H: number, horizonY: number, t: number): boolean {
    if (d.cls !== 'car') return false;
    if (t - this.lastT < MIN_GAP_MS) return false;
    const rel = d.w / W;
    if (rel < 0.035 || rel > 0.55) return false; // trop loin (imprécis) ou trop près
    if (d.x < 2 || d.x + d.w > W - 2 || d.y + d.h > H - 2) return false; // coupée par le bord
    const ratio = d.h / d.w;
    if (ratio < 0.45 || ratio > 1.25) return false; // pas vue de dos
    const below = d.y + d.h - horizonY;
    if (below < 3) return false;
    const h = (below / d.w) * CAR_WIDTH;
    if (h < 0.6 || h > 2.2) return false; // aberrant (véhicule sur un pont, horizon faux…)
    this.lastT = t;
    this.samples.push({ h, cx: (d.x + d.w / 2) / W, w: d.w });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    return true;
  }

  get result(): LearnedCalib {
    const n = this.samples.length;
    if (n < 10) return { height: null, lane: null, progress: n / MIN_SAMPLES, converged: false, samples: n };
    const hs = this.samples.map((s) => s.h);
    const hMed = median(hs);
    const mad = median(hs.map((x) => Math.abs(x - hMed)));
    const ws = this.samples.map((s) => s.w);
    const spread = quantile(ws, 0.9) / Math.max(1, quantile(ws, 0.1));
    // Il faut des voitures à plusieurs distances et des mesures cohérentes.
    const converged = n >= MIN_SAMPLES && mad / hMed < 0.12 && spread >= 1.5;
    const progress = converged ? 1 : Math.min(0.95, (n / MIN_SAMPLES) * 0.7 + Math.min(1, (spread - 1) / 0.5) * 0.3);
    return {
      height: hMed,
      lane: median(this.samples.map((s) => s.cx)),
      progress,
      converged,
      samples: n,
    };
  }
}

/** Fusionne ce qui a été appris sur un trajet avec la valeur déjà connue (moyenne pondérée). */
export function blendLearned(prev: number | null, prevWeight: number, next: number, nextWeight: number): number {
  if (prev === null || prevWeight <= 0) return next;
  return (prev * prevWeight + next * nextWeight) / (prevWeight + nextWeight);
}
