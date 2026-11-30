/* Phone tilt (accelerometer + gyroscope): horizon line and spirit level.
   The "down" vector (gravity) is expressed in the phone's frame:
   x toward the right of the screen, y toward the top of the screen, z out of the screen.
   The back camera looks toward -z. */

export type Vec3 = [number, number, number];

export interface Horizon {
  /** Horizon y coordinate (px, pointing down) at the center of the image. */
  y0: number;
  /** Horizon slope (px per px, y pointing down). */
  slope: number;
  /** Roll in degrees (0 = phone upright, positive = tilted to the right). */
  roll: number;
  /** Camera pitch in degrees (positive = looking down). */
  pitch: number;
}

const DEG = Math.PI / 180;

/** "Down" vector from the deviceorientation beta and gamma angles (in degrees). */
export function downFromOrientation(beta: number, gamma: number): Vec3 {
  const b = beta * DEG;
  const g = gamma * DEG;
  return [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)];
}

/** Image "right" and "up" axes in the phone's frame, depending on screen orientation. */
export function imageAxes(screenAngle: number): { right: Vec3; up: Vec3 } {
  const a = ((Math.round(screenAngle / 90) * 90) % 360 + 360) % 360;
  // 90: phone rotated a quarter turn to the left (top of the phone on the left).
  if (a === 90) return { right: [0, -1, 0], up: [1, 0, 0] };
  if (a === 180) return { right: [-1, 0, 0], up: [0, -1, 0] };
  if (a === 270) return { right: [0, 1, 0], up: [-1, 0, 0] };
  return { right: [1, 0, 0], up: [0, 1, 0] };
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Horizon line in a W×H image with a focal length of `f` px.
 * A ray (X right, Y up, f forward) is horizontal when it is perpendicular to the "down" vector.
 * Returns null if the phone is nearly flat (horizon outside the image).
 */
export function horizonFromDown(down: Vec3, screenAngle: number, _W: number, H: number, f: number): Horizon | null {
  const n = Math.hypot(down[0], down[1], down[2]);
  if (n < 1e-6) return null;
  const d: Vec3 = [down[0] / n, down[1] / n, down[2] / n];
  const { right, up } = imageAxes(screenAngle);
  const r = dot(d, right);
  const u = dot(d, up);
  const fw = -d[2]; // component along the camera's forward axis (-z)
  if (u > -0.2) return null; // image "upside down" or phone lying flat
  const y0 = H / 2 + (fw * f) / u;
  return {
    y0,
    slope: r / u,
    roll: (Math.atan2(r, -u) * 180) / Math.PI,
    pitch: (Math.atan2(fw, -u) * 180) / Math.PI,
  };
}

/** Horizon (px) at image x coordinate x. */
export function horizonAt(h: Horizon, x: number, W: number): number {
  return h.y0 + h.slope * (x - W / 2);
}

/* ---------- Reading the sensors ---------- */

type PermissionFn = () => Promise<'granted' | 'denied' | 'default'>;

/** On iPhone, sensor access must be requested from a user gesture (button). Elsewhere, nothing to request. */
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
 * Smoothed "down" vector. Combines deviceorientation (stable, free of road bumps)
 * and devicemotion (measured gravity), whose sign is checked since it differs between browsers.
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

  /** True if readings are coming in. */
  get available(): boolean {
    return this.down !== null && performance.now() - this.last < 2000;
  }

  private onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const d = downFromOrientation(e.beta, e.gamma);
    this.fromOrientation = d;
    // Near vertical, beta/gamma remain reliable for the down vector; use it until
    // devicemotion takes over.
    if (this.motionSign === 0) this.blend(d, 0.25);
  };

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;
    const n = Math.hypot(a.x, a.y, a.z);
    if (n < 7.5 || n > 12) return; // braking, bump: ignore
    // Per the spec, the reading points up at rest: down is -a.
    let d: Vec3 = [-a.x / n, -a.y / n, -a.z / n];
    if (this.fromOrientation) {
      const agree = dot(d, this.fromOrientation);
      if (Math.abs(agree) > 0.7) this.motionSign = agree > 0 ? 1 : -1;
    }
    if (this.motionSign === 0) return;
    if (this.motionSign < 0) d = [-d[0], -d[1], -d[2]];
    this.blend(d, 0.06); // ≈ 1 s of smoothing at 60 Hz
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
