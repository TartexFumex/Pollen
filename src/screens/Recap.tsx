import { useState } from 'react';
import { Pollen } from '../components/Pollen';
import { RouteMap } from '../components/RouteMap';
import { t } from '../i18n';
import { fmt0, fmt1, fmtClock, fmtDuration, meanGap, safePct, zoneShares } from '../lib/format';
import type { Mood } from '../lib/pollenSvg';
import type { Trip } from '../lib/types';

interface Props {
  trip: Trip;
  onDone: () => void;
  doneLabel?: string;
  /** Deletes this trip from the history (after confirmation). */
  onDelete?: () => Promise<void>;
}

function pctColor(p: number): string {
  return p >= 85 ? 'var(--safe)' : p >= 60 ? 'var(--warn)' : 'var(--danger)';
}

function verdict(p: number | null): { text: string; mood: Mood } {
  if (p === null) return { text: t.recap.tooShort, mood: 'sur' };
  if (p >= 85) return { text: t.recap.great, mood: 'sur' };
  if (p >= 60) return { text: t.recap.good, mood: 'attention' };
  return { text: t.recap.bad, mood: 'danger' };
}

export function Recap({ trip, onDone, doneLabel = t.recap.done, onDelete }: Props) {
  const [del, setDel] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const p = safePct(trip);
  const { text, mood } = verdict(p);
  const shares = zoneShares(trip);
  const gap = meanGap(trip);
  const events = [...trip.events].sort((a, b) => a.t - b.t);
  const darts = trip.events.length;

  return (
    <section className="screen">
      <div className="scroll">
        <div className="head">
          <button type="button" className="icon-btn" onClick={onDone} aria-label={t.common.back}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
          <h1>{t.recap.title}</h1>
        </div>

        {trip.mode === 'demo' && <p className="note">{t.recap.demoNote}</p>}

        <div className="row">
          <Pollen mood={mood} className="recap-pollen" />
          <div className="bubble">{text}</div>
        </div>

        <div className="card recap-score">
          <div>
            <span className="num recap-big" style={p !== null ? { color: pctColor(p) } : undefined}>
              {p !== null ? t.common.pct(p) : '—'}
            </span>
            <span className="muted">{t.recap.ofTimeSafe}</span>
          </div>
          {shares && (
            <>
              <div className="split" aria-hidden="true">
                <span style={{ flex: shares.sur, background: 'var(--safe)' }} />
                <span style={{ flex: shares.attention, background: 'var(--warn)' }} />
                <span style={{ flex: shares.danger, background: 'var(--danger)' }} />
              </div>
              <div className="legend-row">
                <span><i style={{ background: 'var(--safe)' }} />{t.common.zone.sur} {t.common.pct(Math.round(shares.sur))}</span>
                <span><i style={{ background: 'var(--warn)' }} />{t.common.zone.attention} {t.common.pct(Math.round(shares.attention))}</span>
                <span><i style={{ background: 'var(--danger)' }} />{t.common.zone.danger} {t.common.pct(Math.round(shares.danger))}</span>
              </div>
            </>
          )}
        </div>

        <RouteMap route={trip.route} />

        <div className="grid3">
          <div className="tile">
            <span className="label">{t.recap.duration}</span>
            <span className="value num">{fmtDuration(trip.end - trip.start)}</span>
          </div>
          <div className="tile">
            <span className="label">{t.recap.meanGap}</span>
            <span className="value num">{gap !== null ? `${fmt1(gap)} s` : '—'}</span>
          </div>
          <div className="tile">
            <span className="label">{t.recap.stings}</span>
            <span className="value num" style={darts > 0 ? { color: 'var(--danger)' } : undefined}>{darts}</span>
          </div>
        </div>

        <h2>{t.recap.closeCalls}</h2>
        {events.length === 0 ? (
          <p className="note">{t.recap.noCloseCalls}</p>
        ) : (
          <div className="recap-list">
            {events.map((e) => (
              <div className="moment" key={e.t}>
                <span>{`${fmtClock(e.t)} · ${fmt0(e.speed)} km/h`}</span>
                <span className="pill">{`${fmt1(e.min)} s`}</span>
              </div>
            ))}
          </div>
        )}

        {onDelete && trip.id !== undefined && (
          <div className="recap-delete">
            {del === 'idle' ? (
              <button type="button" className="btn btn-ghost btn-danger" onClick={() => setDel('confirm')}>
                {t.recap.delete}
              </button>
            ) : (
              <>
                <p className="note">{t.recap.confirmDelete}</p>
                <div className="confirm">
                  <button
                    type="button"
                    className="btn btn-ghost btn-danger"
                    disabled={del === 'busy'}
                    onClick={async () => {
                      setDel('busy');
                      try {
                        await onDelete();
                      } catch {
                        setDel('idle');
                      }
                    }}
                  >
                    {t.recap.deleteYes}
                  </button>
                  <button type="button" className="btn btn-ghost" disabled={del === 'busy'} onClick={() => setDel('idle')}>
                    {t.recap.keep}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <button type="button" className="btn btn-primary recap-done" onClick={onDone}>
          {doneLabel}
        </button>
      </div>
    </section>
  );
}
