import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { detect, hfovFromMeasure, loadDetector, pickLead } from '../lib/detector';
import { longSideFov, openMainCamera } from '../lib/camera';
import { DemoSim, fitCanvas } from '../lib/engine';
import { fmt0, fmt1 } from '../lib/format';
import type { Calibration as Calib, Settings } from '../lib/types';

interface Props {
  settings: Settings;
  /** Save button label ("Save and start" on the first trip). */
  saveLabel: string;
  onSave: (c: Calib) => void;
  onCancel: () => void;
  /** Go back to automatic calibration. */
  onAuto: () => void;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function Calibration({ settings, saveLabel, onSave, onCancel, onAuto }: Props) {
  const [c, setC] = useState<Calib>(settings.calib);
  const [camOk, setCamOk] = useState<boolean | null>(settings.demo ? false : null);
  const [ratio, setRatio] = useState('16 / 9');
  const [known, setKnown] = useState('10');
  const [measure, setMeasure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Camera preview
  useEffect(() => {
    if (settings.demo) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    (async () => {
      try {
        stream = (await openMainCamera()).stream;
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current!;
        v.srcObject = stream;
        v.onloadedmetadata = () => setRatio(`${v.videoWidth} / ${v.videoHeight}`);
        await v.play();
        setCamOk(true);
      } catch {
        if (!cancelled) setCamOk(false);
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [settings.demo]);

  // Without a camera: a simulated scene to show the guides
  useEffect(() => {
    if (camOk !== false) return;
    const cv = canvasRef.current;
    if (!cv) return;
    fitCanvas(cv);
    const sim = new DemoSim();
    sim.dist = 18;
    sim.draw(cv, c);
  }, [camOk, c]);

  const set = <K extends keyof Calib>(k: K, val: number) => setC((p) => ({ ...p, [k]: val }));

  const runMeasure = async () => {
    const v = videoRef.current;
    const d = parseFloat(known.replace(',', '.'));
    if (!v || !(d > 2 && d < 60)) {
      setMeasure(t.calib.badDistance);
      return;
    }
    setBusy(true);
    setMeasure(t.calib.loading);
    try {
      await loadDetector();
      const dets = await detect(v);
      const lead = pickLead(dets, v.videoWidth, v.videoHeight, c.lane);
      if (!lead) {
        setMeasure(t.calib.noCar);
      } else {
        const W = v.videoWidth;
        const H = v.videoHeight;
        const h = clamp(longSideFov(hfovFromMeasure(lead, W, d), W, H), 40, 95);
        set('hfov', Math.round(h));
        setMeasure(t.calib.measured(fmt0(h)));
      }
    } catch {
      setMeasure(t.calib.noDetector);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="screen">
      <div className="scroll">
        <div className="head">
          <button type="button" className="icon-btn" aria-label={t.common.back} onClick={onCancel}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
          <h1>{t.common.manualSetup}</h1>
        </div>
        {settings.calibMode === 'auto' && (
          <p className="note">{t.calib.autoWarning}</p>
        )}
        <p className="note">{t.calib.intro}</p>

        <div className="calib-view" style={{ aspectRatio: camOk === false ? '16 / 10' : ratio }}>
          <video ref={videoRef} muted playsInline hidden={camOk === false} style={{ objectFit: 'contain' }} />
          <canvas ref={canvasRef} hidden={camOk !== false} />
          <div className="hline" style={{ top: `${c.horizon * 100}%` }}>
            <span>{t.calib.horizon}</span>
          </div>
          <div className="vline" style={{ left: `${c.lane * 100}%` }} />
        </div>
        {camOk === false && (
          <p className="note">{settings.demo ? t.calib.demoPreview : t.calib.noCameraPreview}</p>
        )}

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field">
            <label htmlFor="cal-horizon">
              {t.calib.horizonLine} <output>{t.common.pct(fmt0(c.horizon * 100))}</output>
            </label>
            <input id="cal-horizon" type="range" min={0.25} max={0.7} step={0.01} value={c.horizon} onChange={(e) => set('horizon', +e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cal-lane">
              {t.calib.lane} <output>{t.common.pct(fmt0(c.lane * 100))}</output>
            </label>
            <input id="cal-lane" type="range" min={0.3} max={0.7} step={0.01} value={c.lane} onChange={(e) => set('lane', +e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cal-height">
              {t.calib.height} <output>{fmt1(c.height)} m</output>
            </label>
            <input id="cal-height" type="range" min={0.9} max={1.8} step={0.05} value={c.height} onChange={(e) => set('height', +e.target.value)} />
            <p className="note">{t.calib.heightNote}</p>
          </div>
          <div className="field">
            <label htmlFor="cal-hfov">
              {t.calib.fov} <output>{fmt0(c.hfov)}°</output>
            </label>
            <input id="cal-hfov" type="range" min={45} max={95} step={1} value={c.hfov} onChange={(e) => set('hfov', +e.target.value)} />
            <p className="note">{t.calib.fovNote}</p>
          </div>
        </div>

        {camOk && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>{t.calib.measureTitle}</h2>
            <p className="note">{t.calib.measureNote}</p>
            <div className="row">
              <div className="field grow">
                <label htmlFor="cal-known">{t.calib.knownDistance}</label>
                <input id="cal-known" type="number" inputMode="decimal" min={2} max={60} value={known} onChange={(e) => setKnown(e.target.value)} />
              </div>
              <button type="button" className="btn-small" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={runMeasure}>
                {t.calib.measure}
              </button>
            </div>
            {measure && <p className="note" role="status">{measure}</p>}
          </div>
        )}

        <button type="button" className="btn btn-primary" onClick={() => onSave(c)}>
          {saveLabel}
        </button>
        {settings.calibMode === 'manuel' && (
          <button type="button" className="link-btn" onClick={onAuto}>
            {t.calib.backToAuto}
          </button>
        )}
      </div>
    </section>
  );
}
