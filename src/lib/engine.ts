/* Driving engine: camera (or simulation), detection, GPS, following-time computation,
   Pollen's mood, alerts and trip summary. Independent of React. */
import { detect, detectorReady, estimateDistance, focalPx, loadDetector, pickLead, type Detection } from './detector';
import { AutoCalibrator, blendLearned, type LearnedCalib } from './autocalib';
import { horizontalFov, openMainCamera } from './camera';
import { mergeNight, NightVision, type View } from './lights';
import { roadBottom, RoadCrop } from './dashboard';
import { FocusKeeper, roadPoint, roadSharpness } from './focus';
import { horizonAt, horizonFromDown, screenAngle, TiltSensor, type Horizon } from './sensors';
import { RouteRecorder, zoneCode } from './route';
import type { Calibration, Settings, Trip, Zone } from './types';
import type { Mood } from './pollenSvg';
import { t } from '../i18n';
import { beep, buzz, hush, say } from './voice';

export type DriveZone = Zone | 'dodo' | 'wait';
export type DemoScenario = 'auto' | Zone;

export interface DriveView {
  mode: 'camera' | 'demo';
  /** Message shown over the image (loading, problem). */
  status: string | null;
  /** Why the engine switched to demo mode, if it did. */
  fallback: string | null;
  speedKmh: number | null;
  distance: number | null;
  gap: number | null;
  hasLead: boolean;
  zone: DriveZone;
  mood: Mood;
  message: string;
  fps: number;
  /** Auto-calibration progress (0 → 1), or null when finished or disabled. */
  calibProgress: number | null;
  /** Phone roll in degrees, if the sensors respond. */
  roll: number | null;
  /** Night: the car ahead is also looked for by its tail lights. */
  night: boolean;
}

const MOVING_KMH = 8;
const DEMO_CALIB: Calibration = { hfov: 65, height: 1.25, horizon: 0.42, lane: 0.5 };
const SEVERITY: Record<DriveZone, number> = { wait: 0, dodo: 0, sur: 1, attention: 2, danger: 3 };

export interface EngineElements {
  video: HTMLVideoElement;
  scene: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
}

export class DriveEngine {
  private settings: Settings;
  private els: EngineElements;
  private onUpdate: (v: DriveView) => void;
  private running = false;
  private mode: 'camera' | 'demo';
  private stream: MediaStream | null = null;
  private watchId: number | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private sim = new DemoSim();
  private tilt = new TiltSensor();
  private auto = new AutoCalibrator();
  private nightVision = new NightVision();
  private route = new RouteRecorder();
  private crop = new RoadCrop();
  private focus: FocusKeeper | null = null;
  /** Horizon of the last frame, as a fraction of the height. */
  private horizonFrac: number;
  private muted = false;

  private speedMs: number | null = null;
  private speedAt = 0;
  private lastFix: GeolocationPosition | null = null;

  private distS: number | null = null;
  private lastSeen = 0;
  private lastTick = 0;
  private zone: DriveZone = 'wait';
  private candidate: DriveZone = 'wait';
  private candidateSince = 0;
  private lastSpoken = 0;
  private lastDangerAlert = 0;
  private zoneSince = 0;
  private frames: number[] = [];
  private lastEmit = 0;
  private trip: Trip;
  private view: DriveView;

  constructor(settings: Settings, els: EngineElements, onUpdate: (v: DriveView) => void) {
    this.settings = settings;
    this.els = els;
    this.onUpdate = onUpdate;
    this.horizonFrac = settings.calib.horizon;
    this.mode = settings.demo ? 'demo' : 'camera';
    this.trip = {
      start: Date.now(),
      end: Date.now(),
      mode: this.mode,
      secs: { sur: 0, attention: 0, danger: 0 },
      gapSum: 0,
      gapN: 0,
      maxSpeed: 0,
      events: [],
    };
    this.view = {
      mode: this.mode,
      status: null,
      fallback: null,
      speedKmh: null,
      distance: null,
      gap: null,
      hasLead: false,
      zone: 'wait',
      mood: 'sur',
      message: t.engine.wait,
      fps: 0,
      calibProgress: null,
      roll: null,
      night: false,
    };
  }

  async start(): Promise<void> {
    this.running = true;
    this.trip.start = Date.now();
    void this.requestWakeLock();
    document.addEventListener('visibilitychange', this.onVisibility);

    if (this.mode === 'camera') {
      try {
        await this.startCamera();
        if (!this.running) {
          this.stopCamera();
          return;
        }
      } catch {
        this.toDemo(t.engine.noCamera);
      }
    }
    if (!this.running) return;
    if (this.mode === 'camera') {
      this.emit({ status: t.engine.loading }, true);
      try {
        await loadDetector();
        this.emit({ status: null }, true);
      } catch {
        this.stopCamera();
        this.toDemo(t.engine.noDetector);
      }
    }
    if (!this.running) return;
    if (this.mode === 'camera') {
      this.startGps();
      this.tilt.start();
    }
    this.speak(t.engine.spoken.start, true);
    this.lastTick = performance.now();
    void this.loop();
  }

  stop(): Trip {
    this.running = false;
    this.stopCamera();
    this.tilt.stop();
    if (this.watchId !== null) navigator.geolocation?.clearWatch(this.watchId);
    this.watchId = null;
    document.removeEventListener('visibilitychange', this.onVisibility);
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
    hush();
    this.trip.end = Date.now();
    const trip: Trip = { ...this.trip, secs: { ...this.trip.secs }, events: [...this.trip.events] };
    const route = this.route.result();
    if (route) trip.route = route;
    return trip;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) hush();
  }

  setScenario(s: DemoScenario): void {
    this.sim.scenario = s;
  }

  /* ---------- Sensors ---------- */

  private async startCamera(): Promise<void> {
    this.stream = (await openMainCamera()).stream;
    const v = this.els.video;
    v.srcObject = this.stream;
    v.muted = true;
    v.playsInline = true;
    await v.play();
    const point = () => roadPoint(this.horizonFrac, this.settings.dashTop);
    this.focus = new FocusKeeper({
      track: this.stream.getVideoTracks()[0],
      point,
      measure: roadSharpness(v, point),
      busy: () => this.distS !== null,
    });
    void this.focus.start();
  }

  private stopCamera(): void {
    this.focus?.stop();
    this.focus = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.els.video.srcObject = null;
  }

  private toDemo(reason: string): void {
    this.mode = 'demo';
    this.trip.mode = 'demo';
    this.emit({ mode: 'demo', fallback: reason, status: null }, true);
    setTimeout(() => this.emit({ fallback: null }, true), 6000);
  }

  private startGps(): void {
    if (!navigator.geolocation) return;
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        let v = pos.coords.speed;
        if ((v === null || Number.isNaN(v)) && this.lastFix) {
          const dt = (pos.timestamp - this.lastFix.timestamp) / 1000;
          if (dt > 0.5) v = haversine(this.lastFix.coords, pos.coords) / dt;
        }
        this.lastFix = pos;
        this.route.add(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy ?? 0);
        if (v !== null && !Number.isNaN(v)) {
          this.speedMs = Math.max(0, v);
          this.speedAt = performance.now();
        }
      },
      () => {
        /* GPS denied or unavailable: keep waiting */
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  private onVisibility = () => {
    if (document.visibilityState === 'visible' && this.running) void this.requestWakeLock();
  };

  private async requestWakeLock(): Promise<void> {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  /* ---------- Loop ---------- */

  private async loop(): Promise<void> {
    while (this.running) {
      const now = performance.now();
      let dets: Detection[] = [];
      let W = 0;
      let H = 0;
      let calib = this.settings.calib;
      let horizon: Horizon | null = null;

      if (this.mode === 'camera') {
        const v = this.els.video;
        if (v.readyState >= 2 && v.videoWidth > 0) {
          W = v.videoWidth;
          H = v.videoHeight;
          ({ calib, horizon } = this.liveCalib(W, H));
          this.horizonFrac = calib.horizon;
          try {
            dets = await this.look(v, W, H, calib, horizon, now);
          } catch {
            dets = [];
          }
        }
      } else {
        calib = DEMO_CALIB;
        const c = this.els.scene;
        fitCanvas(c);
        W = c.width;
        H = c.height;
        this.sim.step(now);
        this.sim.draw(c, DEMO_CALIB);
        const d = this.sim.detection(W, H, DEMO_CALIB);
        if (d) dets = [d];
        this.speedMs = this.sim.speedMs;
        this.speedAt = now;
        this.route.add(this.sim.lat, this.sim.lon);
      }

      if (!this.running) break;
      if (W > 0) this.process(dets, W, H, calib, horizon, performance.now());
      this.frames.push(performance.now());
      while (this.frames.length && this.frames[0] < performance.now() - 2000) this.frames.shift();
      await nextFrame();
    }
  }

  /** Vehicles in the camera image. At night, COCO-SSD is backed up by the tail lights. */
  private async look(v: HTMLVideoElement, W: number, H: number, calib: Calibration, horizon: Horizon | null, now: number): Promise<Detection[]> {
    if (!detectorReady()) return [];
    const slope = horizon ? horizon.slope : 0;
    const bottom = roadBottom(H, this.settings.dashTop);
    const view: View = { W, H, calib, slope, bottom };
    const road = this.crop.take(v, bottom);
    if (!this.nightVision.measure(v, view, now)) return detect(road);
    const pairs = this.nightVision.look(v, view, now);
    return mergeNight(await detect(road), pairs);
  }

  /** What auto-calibration learned on this trip (null in manual or demo mode). */
  learned(): LearnedCalib | null {
    if (this.trip.mode !== 'camera' || this.settings.calibMode !== 'auto') return null;
    return this.auto.result;
  }

  /** Calibration for this frame: field of view adjusted to the orientation, horizon from the sensors,
   *  learned height and lane. */
  private liveCalib(W: number, H: number): { calib: Calibration; horizon: Horizon | null } {
    const base = this.settings.calib;
    const hfov = horizontalFov(base.hfov, W, H);
    let calib: Calibration = { ...base, hfov };
    if (this.settings.calibMode !== 'auto') return { calib, horizon: null };
    const horizon = this.tilt.available ? horizonFromDown(this.tilt.down!, screenAngle(), W, H, focalPx(W, hfov)) : null;
    const prev = this.settings.learned;
    const now = this.auto.result;
    // This trip's measurements count once there are enough of them, blended with what was already learned.
    const w = now.samples >= 30 && now.height !== null ? now.samples : 0;
    const height = w ? blendLearned(prev.height, prev.weight, now.height!, w) : prev.height ?? base.height;
    const lane = w && now.lane !== null ? blendLearned(prev.lane, prev.weight, now.lane, w) : prev.lane ?? base.lane;
    calib = { ...calib, height, lane, horizon: horizon ? horizon.y0 / H : base.horizon };
    return { calib, horizon };
  }

  private process(dets: Detection[], W: number, H: number, calib: Calibration, horizon: Horizon | null, now: number): void {
    const dt = Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;

    const bottom = this.mode === 'camera' ? roadBottom(H, this.settings.dashTop) : H;
    const lead = pickLead(dets, W, H, calib.lane);
    if (lead) {
      // Horizon at the car's x position (the phone may be slightly tilted).
      const cx = lead.x + lead.w / 2;
      const c = horizon ? { ...calib, horizon: horizonAt(horizon, cx, W) / H } : calib;
      const raw = estimateDistance(lead, W, H, c, bottom);
      this.distS = this.distS === null || now - this.lastSeen > 1500 ? raw : this.distS + (raw - this.distS) * 0.35;
      this.lastSeen = now;
    } else if (now - this.lastSeen > 1200) {
      this.distS = null;
    }

    const fresh = this.speedMs !== null && now - this.speedAt < 10000;
    const speed = fresh ? this.speedMs! : null;
    const kmh = speed === null ? null : speed * 3.6;
    const moving = kmh !== null && kmh >= MOVING_KMH;
    const hasLead = this.distS !== null;
    const gap = moving && hasLead ? this.distS! / speed! : null;

    // Auto-calibration: only when clearly moving, with a measured horizon and visible wheels.
    if (lead && !lead.lights && horizon && kmh !== null && kmh >= 20) {
      this.auto.add(lead, W, bottom, horizonAt(horizon, lead.x + lead.w / 2, W), now);
    }

    let target: DriveZone;
    if (kmh === null) target = 'wait';
    else if (!moving) target = 'dodo';
    else if (gap === null) target = 'sur';
    else target = gap < 1 ? 'danger' : gap < 2 ? 'attention' : 'sur';

    this.updateZone(target, now);

    // Trip summary
    if (kmh !== null) this.trip.maxSpeed = Math.max(this.trip.maxSpeed, kmh);
    const z = this.zone;
    this.route.mark(moving ? zoneCode(z) : 0);
    if (moving && (z === 'sur' || z === 'attention' || z === 'danger')) {
      this.trip.secs[z] += dt;
      if (gap !== null) {
        this.trip.gapSum += Math.min(gap, 4) * dt;
        this.trip.gapN += dt;
      }
      if (z === 'danger' && gap !== null) {
        const ev = this.trip.events[this.trip.events.length - 1];
        if (ev) ev.min = Math.min(ev.min, gap);
      }
    }

    this.drawOverlay(lead, W, H, z);

    const mood: Mood = z === 'wait' ? 'sur' : z;
    const message =
      z === 'wait' ? t.engine.wait
      : z === 'dodo' ? t.engine.dodo
      : z === 'sur' ? (hasLead ? t.engine.surLead : t.engine.surFree)
      : t.engine[z];
    const fps = this.frames.length / 2;
    const learning = this.mode === 'camera' && this.settings.calibMode === 'auto' && !this.settings.learned.weight;
    const r = this.auto.result;
    const calibProgress = learning && !r.converged ? r.progress : null;
    const roll = horizon ? horizon.roll : null;
    this.emit({ speedKmh: kmh, distance: this.distS, gap, hasLead, zone: z, mood, message, fps, calibProgress, roll, night: this.nightVision.night });
  }

  private updateZone(target: DriveZone, now: number): void {
    if (target !== this.candidate) {
      this.candidate = target;
      this.candidateSince = now;
    }
    if (target === this.zone) return;
    const worse = SEVERITY[target] > SEVERITY[this.zone];
    const delay = worse ? 300 : 1200;
    if (now - this.candidateSince < delay) return;

    const prev = this.zone;
    this.zone = target;
    this.zoneSince = now;
    if (target === 'danger') {
      this.trip.events.push({ t: Date.now(), speed: Math.round((this.speedMs ?? 0) * 3.6), min: Infinity });
      this.alertDanger(now);
    } else if (target === 'attention' && prev === 'sur') {
      this.speak(t.engine.spoken.attention);
    } else if (target === 'sur' && (prev === 'attention' || prev === 'danger')) {
      this.speak(t.engine.spoken.sur);
    }
  }

  private alertDanger(now: number): void {
    this.lastDangerAlert = now;
    this.speak(t.engine.spoken.danger, true);
    if (this.settings.beep && !this.muted) beep();
    if (this.settings.vibrate) buzz();
  }

  private speak(text: string, force = false): void {
    const now = performance.now();
    if (!this.settings.voice || this.muted) return;
    if (!force && now - this.lastSpoken < 3000) return;
    this.lastSpoken = now;
    say(text);
  }

  private emit(patch: Partial<DriveView>, immediate = false): void {
    this.view = { ...this.view, ...patch };
    const now = performance.now();
    // Periodic reminders: lasting danger, and praise now and then.
    if (this.running && this.zone === 'danger' && now - this.lastDangerAlert > 5000) this.alertDanger(now);
    if (this.running && this.zone === 'sur' && this.view.hasLead && now - this.zoneSince > 240000 && now - this.lastSpoken > 240000) {
      this.speak(t.engine.spoken.sur);
    }
    if (!immediate && now - this.lastEmit < 100) return;
    this.lastEmit = now;
    this.onUpdate(this.view);
  }

  /* ---------- Box drawn around the car ---------- */

  private drawOverlay(lead: Detection | null, W: number, H: number, z: DriveZone): void {
    const c = this.els.overlay;
    fitCanvas(c);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!lead || this.distS === null) return;
    const s = Math.max(c.width / W, c.height / H);
    const ox = (c.width - W * s) / 2;
    const oy = (c.height - H * s) / 2;
    const dpr = c.width / Math.max(1, c.clientWidth);
    const color = z === 'danger' ? '#FF453A' : z === 'attention' ? '#FF9F0A' : z === 'sur' ? '#34D399' : '#FFD60A';
    const x = ox + lead.x * s;
    const y = oy + lead.y * s;
    const w = lead.w * s;
    const h = lead.h * s;
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10 * dpr);
    ctx.stroke();
    const label = `${Math.round(this.distS)} m`;
    ctx.font = `700 ${13 * dpr}px Inter, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width + 20 * dpr;
    const th = 24 * dpr;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, Math.max(0, y - th - 4 * dpr), tw, th, 8 * dpr);
    ctx.fill();
    ctx.fillStyle = '#0F0F0F';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 10 * dpr, Math.max(0, y - th - 4 * dpr) + th / 2);
  }
}

/* ---------- Simulation (demo mode) ---------- */

interface Phase {
  gap: number;
  kmh: number;
  dur: number;
}

const AUTO_PHASES: Phase[] = [
  { gap: 2.7, kmh: 84, dur: 8 },
  { gap: 1.5, kmh: 88, dur: 7 },
  { gap: 2.4, kmh: 80, dur: 6 },
  { gap: 0.75, kmh: 92, dur: 5 },
  { gap: 1.6, kmh: 76, dur: 5 },
  { gap: 2.9, kmh: 70, dur: 7 },
  { gap: 2.5, kmh: 0, dur: 6 },
];
const DEMO_ORIGIN = { lat: 45.76, lon: 4.84 };
const FIXED: Record<Zone, number> = { sur: 2.6, attention: 1.5, danger: 0.7 };

export class DemoSim {
  scenario: DemoScenario = 'auto';
  speedMs = 80 / 3.6;
  dist = 60;
  private t0 = 0;
  private last = 0;
  private travelled = 0;
  private sway = 0;
  private east = 0;
  private north = 0;

  /** Simulated position: a winding country road (made-up coordinates). */
  get lat(): number {
    return DEMO_ORIGIN.lat + this.north / 110540;
  }
  get lon(): number {
    return DEMO_ORIGIN.lon + this.east / (111320 * Math.cos((DEMO_ORIGIN.lat * Math.PI) / 180));
  }

  step(now: number): void {
    if (!this.t0) {
      this.t0 = now;
      this.last = now;
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    let phase: Phase;
    if (this.scenario === 'auto') {
      const total = AUTO_PHASES.reduce((a, p) => a + p.dur, 0);
      let t = ((now - this.t0) / 1000) % total;
      phase = AUTO_PHASES[0];
      for (const p of AUTO_PHASES) {
        if (t < p.dur) {
          phase = p;
          break;
        }
        t -= p.dur;
      }
    } else {
      phase = { gap: FIXED[this.scenario], kmh: 86, dur: 1 };
    }
    const targetV = phase.kmh / 3.6;
    this.speedMs += Math.max(-4 * dt, Math.min(3 * dt, targetV - this.speedMs));
    const targetD = this.speedMs < 2 ? 6 : phase.gap * this.speedMs;
    this.dist += (targetD - this.dist) * Math.min(1, dt * 0.9);
    this.travelled += this.speedMs * dt;
    const heading = 0.9 * Math.sin(this.travelled / 450) + this.travelled / 1800;
    this.east += Math.cos(heading) * this.speedMs * dt;
    this.north += Math.sin(heading) * this.speedMs * dt;
    this.sway = Math.sin(now / 1700) * 0.25;
  }

  detection(W: number, H: number, c: Calibration): Detection | null {
    if (this.dist > 140) return null;
    const f = focalPx(W, c.hfov);
    const w = (f * 1.8) / this.dist;
    const h = w * 0.82;
    const yb = c.horizon * H + (f * c.height) / this.dist;
    const cx = W * c.lane + (f * this.sway) / this.dist;
    const n = 1 + (Math.random() - 0.5) * 0.02;
    return { cls: 'car', x: cx - (w * n) / 2, y: yb - h * n, w: w * n, h: h * n, score: 0.9 };
  }

  draw(canvas: HTMLCanvasElement, c: Calibration): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const f = focalPx(W, c.hfov);
    const yh = c.horizon * H;
    const cx = W * c.lane;
    const px = (X: number, Z: number) => cx + (f * X) / Z;
    const py = (Z: number) => yh + (f * c.height) / Z;
    const zNear = (f * c.height) / (H - yh);

    ctx.fillStyle = '#16161A';
    ctx.fillRect(0, 0, W, yh);
    ctx.fillStyle = '#1C1C1E';
    ctx.fillRect(0, yh, W, H - yh);
    // Road
    ctx.fillStyle = '#2E2E32';
    ctx.beginPath();
    ctx.moveTo(cx, yh);
    ctx.lineTo(px(5.4, zNear), H);
    ctx.lineTo(px(-5.4, zNear), H);
    ctx.closePath();
    ctx.fill();
    // Lane markings
    ctx.fillStyle = 'rgba(245,245,240,.55)';
    const off = this.travelled % 12;
    for (const X of [-1.75, 1.75]) {
      for (let z = zNear + 12 - off; z < 160; z += 12) {
        const z1 = z;
        const z2 = z + 3;
        const hw = 0.07;
        ctx.beginPath();
        ctx.moveTo(px(X - hw, z1), py(z1));
        ctx.lineTo(px(X + hw, z1), py(z1));
        ctx.lineTo(px(X + hw, z2), py(z2));
        ctx.lineTo(px(X - hw, z2), py(z2));
        ctx.fill();
      }
    }
    ctx.fillStyle = '#FFD60A';
    for (const X of [-5.2, 5.2]) {
      ctx.beginPath();
      ctx.moveTo(cx, yh);
      ctx.lineTo(px(X, zNear), H);
      ctx.lineTo(px(X * 0.985, zNear), H);
      ctx.fill();
    }

    // Car ahead
    const d = this.detection(W, H, c);
    if (!d) return;
    const { x, y, w, h } = d;
    const r = w * 0.1;
    ctx.fillStyle = '#0F0F0F';
    ctx.fillRect(x + w * 0.06, y + h * 0.82, w * 0.18, h * 0.18);
    ctx.fillRect(x + w * 0.76, y + h * 0.82, w * 0.18, h * 0.18);
    ctx.fillStyle = '#3A3A40';
    ctx.beginPath();
    ctx.roundRect(x, y + h * 0.05, w, h * 0.8, r);
    ctx.fill();
    ctx.fillStyle = '#26262B';
    ctx.beginPath();
    ctx.roundRect(x + w * 0.11, y + h * 0.13, w * 0.78, h * 0.3, r * 0.5);
    ctx.fill();
    const braking = this.speedMs < 21;
    ctx.fillStyle = braking ? '#FF6B61' : '#FF453A';
    ctx.beginPath();
    ctx.roundRect(x + w * 0.04, y + h * 0.5, w * 0.2, h * 0.12, r * 0.3);
    ctx.roundRect(x + w * 0.76, y + h * 0.5, w * 0.2, h * 0.12, r * 0.3);
    ctx.fill();
    ctx.fillStyle = '#9A9A9F';
    ctx.fillRect(x + w * 0.36, y + h * 0.64, w * 0.28, h * 0.11);
  }
}

/* ---------- Utilities ---------- */

export function fitCanvas(c: HTMLCanvasElement): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(c.clientWidth * dpr);
  const h = Math.round(c.clientHeight * dpr);
  if (w > 0 && h > 0 && (c.width !== w || c.height !== h)) {
    c.width = w;
    c.height = h;
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (document.visibilityState === 'hidden') setTimeout(resolve, 250);
    else requestAnimationFrame(() => resolve());
  });
}

function haversine(a: GeolocationCoordinates, b: GeolocationCoordinates): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
