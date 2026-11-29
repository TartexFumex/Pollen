export type Zone = 'sur' | 'attention' | 'danger';

export interface Calibration {
  /** Angle de champ de la caméra sur le grand côté de l'image, en degrés
   *  (converti en champ horizontal selon l'orientation de l'image avant le calcul). */
  hfov: number;
  /** Hauteur du téléphone au-dessus de la route, en mètres. */
  height: number;
  /** Ligne d'horizon, en fraction de la hauteur de l'image (0 = haut). */
  horizon: number;
  /** Axe de la voie, en fraction de la largeur de l'image (0 = gauche). */
  lane: number;
}

export interface Settings {
  name: string;
  voice: boolean;
  vibrate: boolean;
  beep: boolean;
  /** Forcer le mode démo (sans caméra ni GPS). */
  demo: boolean;
  calibrated: boolean;
  /** « auto » : horizon par les capteurs, hauteur et voie apprises en roulant. « manuel » : valeurs de `calib`. */
  calibMode: 'auto' | 'manuel';
  calib: Calibration;
  /** Valeurs apprises par l'auto-calibrage, avec le poids (nombre de mesures) accumulé. */
  learned: { height: number | null; lane: number | null; weight: number };
}

export interface CloseCall {
  /** Horodatage (ms) du début de l'épisode en zone rouge. */
  t: number;
  /** Vitesse en km/h au début de l'épisode. */
  speed: number;
  /** Plus petit temps d'écart pendant l'épisode, en secondes. */
  min: number;
}

export interface Trip {
  id?: number;
  start: number;
  end: number;
  mode: 'camera' | 'demo';
  /** Secondes passées dans chaque zone, véhicule en mouvement. */
  secs: Record<Zone, number>;
  /** Somme et nombre d'échantillons du temps d'écart (voiture devant détectée). */
  gapSum: number;
  gapN: number;
  maxSpeed: number;
  events: CloseCall[];
  /** Tracé GPS compact, coloré par zone (voir lib/route.ts). Absent sur les anciens trajets. */
  route?: number[];
}
