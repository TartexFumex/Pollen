import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { horizontalFov, openMainCamera } from '../lib/camera';
import { minDashTop } from '../lib/dashboard';
import { focalPx } from '../lib/detector';
import { fitCanvas } from '../lib/engine';
import { FocusKeeper, roadPoint, roadSharpness, type FocusState } from '../lib/focus';
import { fmt0 } from '../lib/format';
import { horizonFromDown, motionNeedsPermission, requestMotionPermission, screenAngle, TiltSensor, type Horizon } from '../lib/sensors';
import type { Settings } from '../lib/types';

interface Props {
  settings: Settings;
  /** Main button label ("All set, let's go" before a trip). */
  doneLabel: string;
  /** End of setup, with the measured horizon (fraction of the height) if known. */
  onDone: (horizon: number | null) => void;
  /** Top of the dashboard in the image (fraction of the height, 1 = not visible). */
  onDashTop: (v: number) => void;
  onManual: () => void;
  onCancel: () => void;
}

type Status = 'ok' | 'warn' | 'todo';

interface Check {
  status: Status;
  text: string;
}

export function Setup({ settings, doneLabel, onDone, onDashTop, onManual, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiltRef = useRef(new TiltSensor());
  const [cam, setCam] = useState<{ label: string; main: boolean } | 'error' | null>(null);
  const [focus, setFocus] = useState<FocusState>('pending');
  const [ratio, setRatio] = useState('9 / 16');
  const [pose, setPose] = useState<{ h: Horizon; H: number } | null>(null);
  const [needPerm, setNeedPerm] = useState(motionNeedsPermission);
  const [stableSince, setStableSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  // Latest framing, read by the focus control.
  const horizon = pose ? pose.h.y0 / pose.H : settings.calib.horizon;
  const framing = useRef({ horizon, dashTop: settings.dashTop });
  framing.current = { horizon, dashTop: settings.dashTop };

  // Main camera
  useEffect(() => {
    if (settings.demo) return;
    let stream: MediaStream | null = null;
    let keeper: FocusKeeper | null = null;
    let cancelled = false;
    openMainCamera()
      .then(async (c) => {
        stream = c.stream;
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current!;
        v.srcObject = stream;
        v.onloadedmetadata = () => setRatio(`${v.videoWidth} / ${v.videoHeight}`);
        await v.play();
        if (cancelled) return;
        setCam({ label: c.label, main: c.main });
        const point = () => roadPoint(framing.current.horizon, framing.current.dashTop);
        keeper = new FocusKeeper({ track: stream.getVideoTracks()[0], point, measure: roadSharpness(v, point), onState: setFocus });
        void keeper.start();
      })
      .catch(() => !cancelled && setCam('error'));
    return () => {
      cancelled = true;
      keeper?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [settings.demo]);

  // Tilt sensors and horizon drawing
  useEffect(() => {
    const tilt = tiltRef.current;
    // Listen right away: where permission is required, readings arrive after the button is tapped.
    tilt.start();
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 100) return;
      last = t;
      setNow(t);
      const v = videoRef.current;
      const cv = canvasRef.current;
      if (!v || !cv || !v.videoWidth || !tilt.available || !tilt.down) {
        setPose(null);
        return;
      }
      const W = v.videoWidth;
      const H = v.videoHeight;
      const f = focalPx(W, horizontalFov(settings.calib.hfov, W, H));
      const h = horizonFromDown(tilt.down, screenAngle(), W, H, f);
      setPose(h ? { h, H } : null);
      drawHorizon(cv, h, W, H);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      tilt.stop();
    };
  }, [settings.calib.hfov]);

  const enableSensors = async () => {
    const ok = await requestMotionPermission();
    if (ok) {
      setNeedPerm(false);
      tiltRef.current.stop();
      tiltRef.current.start();
    }
  };

  // Checks
  const checks: Check[] = [];
  if (settings.demo) {
    checks.push({ status: 'warn', text: t.setup.demoOn });
  } else if (cam === 'error') {
    checks.push({ status: 'warn', text: t.setup.noCamera });
  } else if (cam) {
    checks.push(
      cam.main
        ? { status: 'ok', text: t.setup.mainCamera(cam.label) }
        : { status: 'warn', text: t.setup.defaultCamera },
    );
  } else {
    checks.push({ status: 'todo', text: t.setup.openingCamera });
  }

  if (!settings.demo && cam && cam !== 'error') {
    checks.push(
      focus === 'locked'
        ? { status: 'ok', text: t.setup.focusLocked }
        : focus === 'aimed'
          ? { status: 'ok', text: t.setup.focusAimed }
          : focus === 'unsupported'
            ? { status: 'warn', text: t.setup.focusUnsupported }
            : { status: 'todo', text: t.setup.focusPending },
    );
  }

  const dashMin = minDashTop(horizon);

  let levelOk = false;
  if (pose) {
    const roll = pose.h.roll;
    const r = Math.abs(roll);
    checks.push(
      r <= 2
        ? { status: 'ok', text: t.setup.level }
        : { status: r <= 5 ? 'warn' : 'todo', text: t.setup.tilted(fmt0(r), roll > 0) },
    );
    const hy = pose.h.y0 / pose.H;
    const hOk = hy >= 0.28 && hy <= 0.62;
    checks.push(
      hOk
        ? { status: 'ok', text: t.setup.horizonOk }
        : hy < 0.28
          ? { status: 'todo', text: t.setup.horizonLow }
          : { status: 'todo', text: t.setup.horizonHigh },
    );
    levelOk = r <= 2 && hOk;
  } else if (!settings.demo) {
    checks.push(
      needPerm && !pose
        ? { status: 'todo', text: t.setup.enableSensorsHint }
        : { status: 'warn', text: t.setup.noSensors },
    );
  }

  useEffect(() => {
    if (levelOk && stableSince === null) setStableSince(now);
    if (!levelOk && stableSince !== null) setStableSince(null);
  }, [levelOk, now, stableSince]);
  const ready = levelOk && stableSince !== null && now - stableSince > 1000;

  return (
    <section className="screen">
      <div className="scroll">
        <div className="head">
          <button type="button" className="icon-btn" aria-label={t.common.back} onClick={onCancel}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
          <h1>{t.setup.title}</h1>
        </div>
        <p className="note">{t.setup.intro}</p>

        <div className="setup-view" style={{ aspectRatio: ratio }}>
          <video ref={videoRef} muted playsInline />
          <canvas ref={canvasRef} />
          {settings.dashTop < 1 && (
            <div className="dash-mask" style={{ top: `${settings.dashTop * 100}%` }}>
              <span>{t.setup.dashIgnored}</span>
            </div>
          )}
          {pose && (
            <div className="level" aria-hidden="true">
              <span
                className={`bubble-dot${Math.abs(pose.h.roll) <= 2 ? ' ok' : ''}`}
                style={{ left: `${50 + Math.max(-45, Math.min(45, pose.h.roll * 6))}%` }}
              />
            </div>
          )}
        </div>

        {!settings.demo && (
          <div className="card field">
            <label htmlFor="dash-hidden">
              {t.setup.dash} <output>{settings.dashTop < 1 ? t.common.pct(fmt0((1 - settings.dashTop) * 100)) : t.setup.dashNone}</output>
            </label>
            <input
              id="dash-hidden"
              type="range"
              min={0}
              max={Math.max(Math.round((1 - dashMin) * 100), Math.round((1 - settings.dashTop) * 100))}
              step={1}
              value={Math.round((1 - settings.dashTop) * 100)}
              onChange={(e) => onDashTop(1 - +e.target.value / 100)}
            />
            <p className="note">{t.setup.dashNote}</p>
          </div>
        )}

        <ul className="checks" aria-live="polite">
          {checks.map((c) => (
            <li key={c.text}>
              <span className={`mark ${c.status === 'ok' ? 'ok' : c.status === 'warn' ? 'warn' : ''}`} aria-hidden="true">
                {c.status === 'ok' ? '✓' : c.status === 'warn' ? '!' : '·'}
              </span>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>

        {needPerm && !pose && !settings.demo && (
          <button type="button" className="btn btn-ghost" onClick={enableSensors}>
            {t.setup.enableSensors}
          </button>
        )}

        <p className="note">{t.setup.autoNote}</p>

        <button type="button" className="btn btn-primary" onClick={() => onDone(pose ? pose.h.y0 / pose.H : null)}>
          {ready || settings.demo ? doneLabel : t.setup.continueAnyway}
        </button>
        <button type="button" className="link-btn" onClick={onManual}>
          {t.common.manualSetup}
        </button>
      </div>
    </section>
  );
}

function drawHorizon(cv: HTMLCanvasElement, h: Horizon | null, W: number, H: number) {
  fitCanvas(cv);
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!h) return;
  // The video is shown with "contain": same scale on both axes.
  const s = Math.min(cv.width / W, cv.height / H);
  const ox = (cv.width - W * s) / 2;
  const oy = (cv.height - H * s) / 2;
  const y = (x: number) => oy + (h.y0 + h.slope * (x - W / 2)) * s;
  const ok = Math.abs(h.roll) <= 2;
  ctx.strokeStyle = ok ? '#34D399' : '#FFD60A';
  ctx.lineWidth = 3 * (cv.width / Math.max(1, cv.clientWidth));
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.moveTo(ox, y(0));
  ctx.lineTo(ox + W * s, y(W));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.font = `600 ${12 * (cv.width / Math.max(1, cv.clientWidth))}px Inter, system-ui, sans-serif`;
  ctx.fillText(t.setup.horizon, ox + 8, y(0) - 8);
}
