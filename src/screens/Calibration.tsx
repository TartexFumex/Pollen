import { useEffect, useRef, useState } from 'react';
import { detect, hfovFromMeasure, loadDetector, pickLead } from '../lib/detector';
import { longSideFov, openMainCamera } from '../lib/camera';
import { DemoSim, fitCanvas } from '../lib/engine';
import { fmt0, fmt1 } from '../lib/format';
import type { Calibration as Calib, Settings } from '../lib/types';

interface Props {
  settings: Settings;
  /** Libellé du bouton d'enregistrement (« Enregistrer et démarrer » au premier trajet). */
  saveLabel: string;
  onSave: (c: Calib) => void;
  onCancel: () => void;
  /** Revenir au calibrage automatique. */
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

  // Aperçu caméra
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

  // Sans caméra : une scène simulée pour visualiser les repères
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
      setMeasure('Indique une distance entre 2 et 60 m.');
      return;
    }
    setBusy(true);
    setMeasure('Je charge mes yeux…');
    try {
      await loadDetector();
      const dets = await detect(v);
      const lead = pickLead(dets, v.videoWidth, v.videoHeight, c.lane);
      if (!lead) {
        setMeasure('Je ne vois pas de voiture dans l’axe. Recadre et réessaie.');
      } else {
        const W = v.videoWidth;
        const H = v.videoHeight;
        const h = clamp(longSideFov(hfovFromMeasure(lead, W, d), W, H), 40, 95);
        set('hfov', Math.round(h));
        setMeasure(`Champ mesuré : ${fmt0(h)}°. Pense à enregistrer.`);
      }
    } catch {
      setMeasure('Détection indisponible. Ouvre l’appli une fois avec du réseau.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="screen">
      <div className="scroll">
        <div className="head">
          <button type="button" className="icon-btn" aria-label="Retour" onClick={onCancel}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
          <h1>Réglage manuel</h1>
        </div>
        {settings.calibMode === 'auto' && (
          <p className="note">Tu es en calibrage automatique. Enregistrer ici passe en réglage manuel : l’horizon et la hauteur ne seront plus mesurés tout seuls.</p>
        )}
        <p className="note">
          Fixe le téléphone derrière le pare-brise, caméra vers la route. Aligne la ligne pointillée horizontale sur
          l’horizon et la verticale sur le milieu de ta voie.
        </p>

        <div className="calib-view" style={{ aspectRatio: camOk === false ? '16 / 10' : ratio }}>
          <video ref={videoRef} muted playsInline hidden={camOk === false} style={{ objectFit: 'contain' }} />
          <canvas ref={canvasRef} hidden={camOk !== false} />
          <div className="hline" style={{ top: `${c.horizon * 100}%` }}>
            <span>Horizon</span>
          </div>
          <div className="vline" style={{ left: `${c.lane * 100}%` }} />
        </div>
        {camOk === false && (
          <p className="note">{settings.demo ? 'Mode démo : aperçu simulé.' : 'Caméra indisponible : aperçu simulé. Tu peux quand même régler les valeurs.'}</p>
        )}

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="field">
            <label htmlFor="cal-horizon">
              Ligne d’horizon <output>{fmt0(c.horizon * 100)} %</output>
            </label>
            <input id="cal-horizon" type="range" min={0.25} max={0.7} step={0.01} value={c.horizon} onChange={(e) => set('horizon', +e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cal-lane">
              Milieu de la voie <output>{fmt0(c.lane * 100)} %</output>
            </label>
            <input id="cal-lane" type="range" min={0.3} max={0.7} step={0.01} value={c.lane} onChange={(e) => set('lane', +e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cal-height">
              Hauteur du téléphone <output>{fmt1(c.height)} m</output>
            </label>
            <input id="cal-height" type="range" min={0.9} max={1.8} step={0.05} value={c.height} onChange={(e) => set('height', +e.target.value)} />
            <p className="note">Environ 1,2 m dans une citadine, 1,5 m dans un SUV.</p>
          </div>
          <div className="field">
            <label htmlFor="cal-hfov">
              Champ de la caméra <output>{fmt0(c.hfov)}°</output>
            </label>
            <input id="cal-hfov" type="range" min={45} max={95} step={1} value={c.hfov} onChange={(e) => set('hfov', +e.target.value)} />
            <p className="note">Mesuré sur le grand côté de l’image. Environ 69° pour la caméra principale de la plupart des téléphones.</p>
          </div>
        </div>

        {camOk && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Mesurer avec une voiture garée</h2>
            <p className="note">Place-toi derrière une voiture garée, à une distance que tu connais (par exemple 10 m), puis mesure.</p>
            <div className="row">
              <div className="field grow">
                <label htmlFor="cal-known">Distance réelle (m)</label>
                <input id="cal-known" type="number" inputMode="decimal" min={2} max={60} value={known} onChange={(e) => setKnown(e.target.value)} />
              </div>
              <button type="button" className="btn-small" style={{ alignSelf: 'flex-end' }} disabled={busy} onClick={runMeasure}>
                Mesurer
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
            Revenir au calibrage automatique
          </button>
        )}
      </div>
    </section>
  );
}
