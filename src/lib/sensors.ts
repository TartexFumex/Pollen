/* Inclinaison du téléphone (accéléromètre + gyroscope) : ligne d'horizon et niveau à bulle.
   Le vecteur « bas » (gravité) est exprimé dans le repère du téléphone :
   x vers la droite de l'écran, y vers le haut de l'écran, z sortant de l'écran.
   La caméra arrière regarde vers -z. */

export type Vec3 = [number, number, number];

export interface Horizon {
  /** Ordonnée de l'horizon (px, vers le bas) au centre de l'image. */
  y0: number;
  /** Pente de l'horizon (px par px, y vers le bas). */
  slope: number;
  /** Roulis en degrés (0 = téléphone bien droit, positif = penché vers la droite). */
  roll: number;
  /** Angle de plongée de la caméra en degrés (positif = elle regarde vers le bas). */
  pitch: number;
}

const DEG = Math.PI / 180;

/** Vecteur « bas » à partir des angles beta et gamma de deviceorientation (en degrés). */
export function downFromOrientation(beta: number, gamma: number): Vec3 {
  const b = beta * DEG;
  const g = gamma * DEG;
  return [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)];
}

/** Axes « droite » et « haut » de l'image dans le repère du téléphone, selon l'orientation de l'écran. */
export function imageAxes(screenAngle: number): { right: Vec3; up: Vec3 } {
  const a = ((Math.round(screenAngle / 90) * 90) % 360 + 360) % 360;
  // 90 : téléphone tourné d'un quart de tour vers la gauche (haut du téléphone à gauche).
  if (a === 90) return { right: [0, -1, 0], up: [1, 0, 0] };
  if (a === 180) return { right: [-1, 0, 0], up: [0, -1, 0] };
  if (a === 270) return { right: [0, 1, 0], up: [-1, 0, 0] };
  return { right: [1, 0, 0], up: [0, 1, 0] };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Ligne d'horizon dans une image W×H dont la focale vaut `f` px.
 * Un rayon (X à droite, Y en haut, f vers l'avant) est horizontal quand il est perpendiculaire au vecteur « bas ».
 * Renvoie null si le téléphone est presque à plat (horizon hors de l'image).
 */
export function horizonFromDown(down: Vec3, screenAngle: number, _W: number, H: number, f: number): Horizon | null {
  const n = Math.hypot(down[0], down[1], down[2]);
  if (n < 1e-6) return null;
  const d: Vec3 = [down[0] / n, down[1] / n, down[2] / n];
  const { right, up } = imageAxes(screenAngle);
  const r = dot(d, right);
  const u = dot(d, up);
  const fw = -d[2]; // composante vers l'avant de la caméra (-z)
  if (u > -0.2) return null; // image « à l'envers » ou téléphone à plat
  const y0 = H / 2 + (fw * f) / u;
  return {
    y0,
    slope: r / u,
    roll: (Math.atan2(r, -u) * 180) / Math.PI,
    pitch: (Math.atan2(fw, -u) * 180) / Math.PI,
  };
}

/** Horizon (px) à l'abscisse x de l'image. */
export function horizonAt(h: Horizon, x: number, W: number): number {
  return h.y0 + h.slope * (x - W / 2);
}

/* ---------- Lecture des capteurs ---------- */

type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>;

/** Sur iPhone, l'accès aux capteurs se demande depuis un geste (bouton). Ailleurs, rien à demander. */
export function motionNeedsPermission(): boolean {
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: PermissionFn } }).DeviceOrientationEvent;
  return typeof D?.requestPermission === 'function';
}

export async function requestMotionPermission(): Promise<boolean> {
  const w = window as unknown as {
    DeviceOrientationEvent?: { requestPermission?: PermissionFn };
    DeviceMotionEvent?: { requestPermission?: PermissionFn };
  };
  try {
    if (typeof w.DeviceOrientationEvent?.requestPermission === 'function') {
      const r = await w.DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') return false;
    }
    if (typeof w.DeviceMotionEvent?.requestPermission === 'function') {
      await w.DeviceMotionEvent.requestPermission().catch(() => 'denied');
    }
    return true;
  } catch {
    return false;
  }
}

export function screenAngle(): number {
  const a = screen.orientation?.angle;
  if (typeof a === 'number') return a;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? (legacy + 360) % 360 : 0;
}

/**
 * Vecteur « bas » lissé. On combine deviceorientation (stable, sans les secousses de la route)
 * et devicemotion (gravité mesurée) dont on vérifie le signe, qui diffère selon les navigateurs.
 */
export class TiltSensor {
  down: Vec3 | null = null;
  private fromOrientation: Vec3 | null = null;
  private motionSign = 0;
  private last = 0;
  private listening = false;

  start(): void {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', this.onOrientation);
    window.addEventListener('devicemotion', this.onMotion);
  }

  stop(): void {
    this.listening = false;
    window.removeEventListener('deviceorientation', this.onOrientation);
    window.removeEventListener('devicemotion', this.onMotion);
  }

  /** Vrai si des mesures arrivent. */
  get available(): boolean {
    return this.down !== null && performance.now() - this.last < 2000;
  }

  private onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const d = downFromOrientation(e.beta, e.gamma);
    this.fromOrientation = d;
    // Près de la verticale, beta/gamma restent fiables pour le vecteur bas ; on l'utilise tant que
    // devicemotion n'a pas pris le relais.
    if (this.motionSign === 0) this.blend(d, 0.25);
  };

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    const n = Math.hypot(a.x, a.y, a.z);
    if (n < 7.5 || n > 12) return; // freinage, bosse : on ignore
    // Selon la spécification, la mesure pointe vers le haut au repos : le bas vaut -a.
    let d: Vec3 = [-a.x / n, -a.y / n, -a.z / n];
    if (this.fromOrientation) {
      const agree = dot(d, this.fromOrientation);
      if (Math.abs(agree) > 0.7) this.motionSign = agree > 0 ? 1 : -1;
    }
    if (this.motionSign === 0) return;
    if (this.motionSign < 0) d = [-d[0], -d[1], -d[2]];
    this.blend(d, 0.06); // ≈ 1 s de lissage à 60 Hz
  };

  private blend(d: Vec3, k: number): void {
    this.last = performance.now();
    if (!this.down) {
      this.down = d;
      return;
    }
    const m: Vec3 = [
      this.down[0] + (d[0] - this.down[0]) * k,
      this.down[1] + (d[1] - this.down[1]) * k,
      this.down[2] + (d[2] - this.down[2]) * k,
    ];
    const n = Math.hypot(m[0], m[1], m[2]) || 1;
    this.down = [m[0] / n, m[1] / n, m[2] / n];
  }
}
