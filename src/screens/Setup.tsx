import { useEffect, useRef, useState } from 'react';
import { horizontalFov, openMainCamera } from '../lib/camera';
import { focalPx } from '../lib/detector';
import { fitCanvas } from '../lib/engine';
import { fmt0 } from '../lib/format';
import { horizonFromDown, motionNeedsPermission, requestMotionPermission, screenAngle, TiltSensor, type Horizon } from '../lib/sensors';
import type { Settings } from '../lib/types';

interface Props {
  settings: Settings;
  /** Libellé du bouton principal (« C'est bon, on roule » avant un trajet). */
  doneLabel: string;
  /** Fin de l'installation, avec l'horizon mesuré (fraction de la hauteur) s'il est connu. */
  onDone: (horizon: number | null) => void;
  onManual: () => void;
  onCancel: () => void;
}

type Status = 'ok' | 'warn' | 'todo';

interface Check {
  status: Status;
  text: string;
}

export function Setup({ settings, doneLabel, onDone, onManual, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiltRef = useRef(new TiltSensor());
  const [cam, setCam] = useState<{ label: string; main: boolean } | 'error' | null>(null);
  const [ratio, setRatio] = useState('9 / 16');
  const [pose, setPose] = useState<{ h: Horizon; H: number } | null>(null);
  const [needPerm, setNeedPerm] = useState(motionNeedsPermission);
  const [stableSince, setStableSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  // Caméra principale
  useEffect(() => {
    if (settings.demo) return;
    let stream: MediaStream | null = null;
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
        setCam({ label: c.label, main: c.main });
      })
      .catch(() => !cancelled && setCam('error'));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [settings.demo]);

  // Capteurs d'inclinaison et dessin de l'horizon
  useEffect(() => {
    const tilt = tiltRef.current;
    // On écoute tout de suite : là où une autorisation est requise, les mesures arrivent après le bouton.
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

  // Vérifications
  const checks: Check[] = [];
  if (settings.demo) {
    checks.push({ status: 'warn', text: 'Mode démo activé : l’installation se fait avec la caméra. Désactive le mode démo dans Réglages.' });
  } else if (cam === 'error') {
    checks.push({ status: 'warn', text: 'Caméra indisponible. Autorise la caméra pour ce site dans ton navigateur.' });
  } else if (cam) {
    checks.push(
      cam.main
        ? { status: 'ok', text: `Caméra principale choisie${cam.label ? ` (${cam.label})` : ''}.` }
        : { status: 'warn', text: 'Caméra arrière par défaut : vérifie que ce n’est pas l’ultra grand-angle.' },
    );
  } else {
    checks.push({ status: 'todo', text: 'Ouverture de la caméra…' });
  }

  let levelOk = false;
  if (pose) {
    const roll = pose.h.roll;
    const side = roll > 0 ? 'la droite' : 'la gauche';
    const r = Math.abs(roll);
    checks.push(
      r <= 2
        ? { status: 'ok', text: 'Téléphone bien droit.' }
        : { status: r <= 5 ? 'warn' : 'todo', text: `Téléphone penché de ${fmt0(r)}° vers ${side} : redresse-le.` },
    );
    const hy = pose.h.y0 / pose.H;
    const hOk = hy >= 0.28 && hy <= 0.62;
    checks.push(
      hOk
        ? { status: 'ok', text: 'Horizon bien placé : on voit la route et les voitures loin devant.' }
        : hy < 0.28
          ? { status: 'todo', text: 'La caméra regarde trop vers le sol : redresse le haut du téléphone.' }
          : { status: 'todo', text: 'La caméra regarde trop vers le ciel : penche un peu le haut du téléphone vers l’avant.' },
    );
    levelOk = r <= 2 && hOk;
  } else if (!settings.demo) {
    checks.push(
      needPerm && !pose
        ? { status: 'todo', text: 'Active les capteurs d’inclinaison pour placer l’horizon tout seul.' }
        : { status: 'warn', text: 'Capteurs d’inclinaison indisponibles : l’horizon restera à sa valeur par défaut.' },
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
          <button type="button" className="icon-btn" aria-label="Retour" onClick={onCancel}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
          <h1>Installation</h1>
        </div>
        <p className="note">Fixe le téléphone derrière le pare-brise, caméra vers la route, puis suis les indications.</p>

        <div className="setup-view" style={{ aspectRatio: ratio }}>
          <video ref={videoRef} muted playsInline />
          <canvas ref={canvasRef} />
          {pose && (
            <div className="level" aria-hidden="true">
              <span
                className={`bubble-dot${Math.abs(pose.h.roll) <= 2 ? ' ok' : ''}`}
                style={{ left: `${50 + Math.max(-45, Math.min(45, pose.h.roll * 6))}%` }}
              />
            </div>
          )}
        </div>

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
            Activer les capteurs
          </button>
        )}

        <p className="note">
          Ensuite, pendant les premières minutes de route, je mesure moi-même la hauteur du téléphone et le milieu de ta voie en
          suivant les voitures de devant. Le champ de la caméra est réglé pour une caméra principale standard ; pour plus de
          précision, mesure-le avec une voiture garée dans le réglage manuel.
        </p>

        <button type="button" className="btn btn-primary" onClick={() => onDone(pose ? pose.h.y0 / pose.H : null)}>
          {ready || settings.demo ? doneLabel : 'Continuer quand même'}
        </button>
        <button type="button" className="link-btn" onClick={onManual}>
          Réglage manuel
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
  // La vidéo est affichée en « contain » : même échelle sur les deux axes.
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
  ctx.fillText('Horizon', ox + 8, y(0) - 8);
}
