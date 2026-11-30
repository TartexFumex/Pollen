import { Pollen } from '../components/Pollen';
import { t } from '../i18n';
import { fmtClock, fmtDay, fmtDuration, safePct, zoneShares } from '../lib/format';
import type { Trip } from '../lib/types';

interface Props {
  trips: Trip[];
  onOpen: (t: Trip) => void;
}

function pctColor(p: number): string {
  return p >= 85 ? 'var(--safe)' : p >= 60 ? 'var(--warn)' : 'var(--danger)';
}

function TripRow({ trip, onOpen }: { trip: Trip; onOpen: (t: Trip) => void }) {
  const p = safePct(trip);
  const shares = zoneShares(trip);
  const n = trip.events.length;
  const bits = [fmtDuration(trip.end - trip.start), t.trips.stings(n)];
  if (trip.mode === 'demo') bits.push(t.trips.demo);

  return (
    <button type="button" className="trip" onClick={() => onOpen(trip)}>
      <span className="top">
        <span>
          <strong>{fmtDay(trip.start)}</strong> <span className="muted">{fmtClock(trip.start)}</span>
        </span>
        <span className="num" style={p !== null ? { color: pctColor(p) } : undefined}>
          {p !== null ? t.common.pct(p) : '—'}
        </span>
      </span>
      {shares && (
        <span className="split trip-split" aria-hidden="true">
          <span style={{ flex: shares.sur, background: 'var(--safe)' }} />
          <span style={{ flex: shares.attention, background: 'var(--warn)' }} />
          <span style={{ flex: shares.danger, background: 'var(--danger)' }} />
        </span>
      )}
      <span className="note">{bits.join(' · ')}</span>
    </button>
  );
}

export function Trips({ trips, onOpen }: Props) {
  const pcts = trips.map(safePct).filter((p): p is number => p !== null);
  const mean = pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null;

  return (
    <section className="screen">
      <div className="scroll">
        <h1>{t.trips.title}</h1>
        {trips.length === 0 ? (
          <div className="empty">
            <Pollen mood="dodo" />
            <h2>{t.trips.emptyTitle}</h2>
            <p className="note">{t.trips.emptyText}</p>
          </div>
        ) : (
          <>
            <div className="grid2">
              <div className="card stat">
                <span className="label">{t.trips.count}</span>
                <span className="value num">{trips.length}</span>
              </div>
              <div className="card stat">
                <span className="label">{t.trips.meanSafe}</span>
                <span className="value num" style={mean !== null ? { color: pctColor(mean) } : undefined}>
                  {mean !== null ? t.common.pct(mean) : '—'}
                </span>
              </div>
            </div>
            <div className="trip-list">
              {trips.map((trip) => (
                <TripRow key={trip.id ?? trip.start} trip={trip} onOpen={onOpen} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
