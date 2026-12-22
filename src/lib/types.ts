import type { LangSetting } from '../i18n';

/** Zone ids are stored with each trip, so they stay in French: sur = safe, attention = caution. */
export type Zone = 'sur' | 'attention' | 'danger';

export interface Calibration {
  /** Camera field of view along the long side of the image, in degrees
   *  (converted to a horizontal field of view for the image orientation before use). */
  hfov: number;
  /** Height of the phone above the road, in meters. */
  height: number;
  /** Horizon line, as a fraction of the image height (0 = top). */
  horizon: number;
  /** Lane center, as a fraction of the image width (0 = left). */
  lane: number;
}

export interface Settings {
  name: string;
  /** Interface language: follow the browser ("auto"), or French / English. */
  lang: LangSetting;
  voice: boolean;
  vibrate: boolean;
  beep: boolean;
  /** Force demo mode (no camera or GPS). */
  demo: boolean;
  calibrated: boolean;
  /** "auto": horizon from the sensors, height and lane learned while driving. "manuel" (manual): values from `calib`. */
  calibMode: 'auto' | 'manuel';
  calib: Calibration;
  /** Top of the dashboard, as a fraction of the image height (1 = not visible). Everything below is ignored. */
  dashTop: number;
  /** Values learned by auto-calibration, with the accumulated weight (number of measurements). */
  learned: { height: number | null; lane: number | null; weight: number };
}

export interface CloseCall {
  /** Timestamp (ms) when the red-zone episode started. */
  t: number;
  /** Speed in km/h when the episode started. */
  speed: number;
  /** Shortest following time during the episode, in seconds. */
  min: number;
}

export interface Trip {
  id?: number;
  start: number;
  end: number;
  mode: 'camera' | 'demo';
  /** Seconds spent in each zone while moving. */
  secs: Record<Zone, number>;
  /** Sum and sample count of the following time (car detected ahead). */
  gapSum: number;
  gapN: number;
  maxSpeed: number;
  events: CloseCall[];
  /** Compact GPS route, colored by zone (see lib/route.ts). Missing on older trips. */
  route?: number[];
}
