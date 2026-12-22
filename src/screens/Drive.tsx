import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { Pollen } from '../components/Pollen';
import type { LearnedCalib } from '../lib/autocalib';
import { DriveEngine, type DemoScenario, type DriveView } from '../lib/engine';
import { fmt0, fmt1 } from '../lib/format';
import type { Settings, Trip } from '../lib/types';

interface Props {
  settings: Settings;
  offlineReady: boolean;
  onStop: (trip: Trip, learned: LearnedCalib | null) => void;
}

const ZONE_COLOR = { sur: 'var(--safe)', attention: 'var(--warn)', danger: 'var(--danger)', dodo: 'var(--muted)', wait: 'var(--muted)' };

/** Marker position on the gauge (segments 1 / 1 / 1.4). */
function markerPct(gap: number | null): number {
  if (gap === null) return 100 * (2.7 / 3.4);
  const unit = 100 / 3.4;
  if (gap < 1) return Math.max(1.5, gap * unit);
  if (gap < 2) return unit + (gap - 1) * unit;
  return Math.min(98.5, 2 * unit + (Math.min(gap - 2, 1.5) / 1.5) * 1.4 * unit);
}

export function Drive({ settings, offlineReady, onStop }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<DriveEngine | null>(null);
  const [view, setView] = useState<DriveView | null>(null);
  const [muted, setMuted] = useState(false);
  const [scenario, setScenario] = useState<DemoScenario>('auto');

  useEffect(() => {
    const engine = new DriveEngine(
      settings,
      { video: videoRef.current!, scene: sceneRef.current!, overlay: overlayRef.current! },
      setView,
    );
    engineRef.current = engine;
    void engine.start();
    return () => {
      engine.stop();
      engineRef.current = null;
    };
    // The engine lives as long as the driving screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = () => {
    const e = engineRef.current;
    if (!e) return;
    engineRef.current = null;
    const learned = e.learned();
    onStop(e.stop(), learned);
  };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    engineRef.current?.setMuted(m);
  };

  const pick = (s: DemoScenario) => {
    setScenario(s);
    engineRef.current?.setScenario(s);
  };

  const v = view;
  const zone = v?.zone ?? 'wait';
  const demo = (v?.mode ?? (settings.demo ? 'demo' : 'camera')) === 'demo';
  const gapText = v?.gap != null ? `${fmt1(v.gap)} s` : '—';
  const sub =
    zone === 'dodo' ? t.drive.sub.dodo
    : zone === 'wait' ? t.drive.sub.wait
    : !v?.hasLead ? t.drive.sub.noLead
    : t.drive.sub.gap;

  return (
    <section id="drive" className="screen" style={{ ['--zone' as string]: ZONE_COLOR[zone] }}>
      <div className="cam">
        <video ref={videoRef} hidden={demo} muted playsInline />
        <canvas ref={sceneRef} className="scene" hidden={!demo} />
        <canvas ref={overlayRef} className="overlay" />
        <div className="topbar">
          <div className="speed">
            <span className="num">{v?.speedKmh != null ? fmt0(v.speedKmh) : '—'}</span>
            <small>km/h</small>
          </div>
          <div className="chips">
            {offlineReady && (
              <span className="chip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                {t.drive.offline}
              </span>
            )}
            {v?.calibProgress != null && (
              <span className="chip" title={t.drive.autoCalibHint}>
                {t.drive.autoCalib(fmt0(v.calibProgress * 100))}
              </span>
            )}
            {v?.night && (
              <span className="chip" title={t.drive.nightHint}>
                {t.drive.night}
              </span>
            )}
            {v?.roll != null && Math.abs(v.roll) > 5 && <span className="chip chip-warn">{t.drive.tilted}</span>}
            <span className="chip">{demo ? t.drive.demo : t.drive.fps(fmt0(v?.fps ?? 0))}</span>
          </div>
        </div>
        {v?.status && <div className="status-msg" role="status">{v.status}</div>}
        {v?.fallback && !v.status && <div className="status-msg fallback" role="status">{v.fallback}</div>}
        {demo && (
          <div className="demo-bar" role="group" aria-label={t.drive.scenarios}>
            {(['auto', 'sur', 'attention', 'danger'] as DemoScenario[]).map((s) => (
              <button key={s} type="button" aria-pressed={scenario === s} onClick={() => pick(s)}>
                {t.drive.scenario[s]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <div className="talk">
          <Pollen mood={v?.mood ?? 'sur'} />
          <div className="bubble" aria-live="polite">{v?.message ?? t.engine.spoken.start}</div>
        </div>
        <div className="gapline">
          <span className="big num">{gapText}</span>
          <span className="sub">
            {sub[0]}
            <br />
            {sub[1]}
          </span>
        </div>
        <div className="gauge" aria-hidden="true">
          <div className="bar">
            <span style={{ flex: 1, background: 'var(--danger)' }} />
            <span style={{ flex: 1, background: 'var(--warn)' }} />
            <span style={{ flex: 1.4, background: 'var(--safe)' }} />
            <div className="marker" style={{ left: `${markerPct(v?.hasLead ? v.gap : null)}%`, opacity: v?.gap != null || zone === 'sur' ? 1 : 0.3 }} />
          </div>
          <div className="legend">
            {t.drive.legend.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={stop}>
            {t.drive.stop}
          </button>
          <button type="button" className="icon-btn" aria-pressed={muted} aria-label={muted ? t.drive.unmute : t.drive.mute} onClick={toggleMute}>
            {muted ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H2v6h4l5 4V5z" />
                <path d="m22 9-6 6M16 9l6 6" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H2v6h4l5 4V5z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M19 5a10 10 0 0 1 0 14" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
