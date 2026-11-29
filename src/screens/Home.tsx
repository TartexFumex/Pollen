import { InstallCard } from '../components/InstallCard';
import { Pollen } from '../components/Pollen';
import { safePct, startOfWeek } from '../lib/format';
import type { Settings, Trip } from '../lib/types';

interface Props {
  settings: Settings;
  trips: Trip[];
  onStart: () => void;
  onCalibrate: () => void;
  onOpenTrip: (t: Trip) => void;
}

function pctColor(p: number): string {
  return p >= 85 ? 'var(--safe)' : p >= 60 ? 'var(--warn)' : 'var(--danger)';
}

function greeting(name: string): string {
  const h = new Date().getHours();
  const hello = h >= 5 && h < 18 ? 'Bonjour' : 'Bonsoir';
  const n = name.trim();
  return n ? `${hello} ${n}` : hello;
}

export function Home({ settings, trips, onStart, onCalibrate, onOpenTrip }: Props) {
  const last = trips.length > 0 ? trips[0] : null;
  const lastPct = last ? safePct(last) : null;
  const weekStart = startOfWeek();
  const weekCount = trips.filter((t) => t.start >= weekStart).length;

  return (
    <section className="screen">
      <div className="scroll">
        <div className="hello">
          <span className="muted">{greeting(settings.name)}</span>
          <h1>Prêt à rouler ?</h1>
        </div>

        <div className="hero">
          <Pollen mood="sur" />
          <p>Fixe le téléphone derrière le pare-brise, je surveille la route avec toi.</p>
          <button type="button" className="btn btn-dark" onClick={onStart}>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4v16l13-8z" fill="currentColor" />
            </svg>
            Démarrer le trajet
          </button>
        </div>

        <div className="grid2">
          {last ? (
            <button type="button" className="card stat card-tap" onClick={() => onOpenTrip(last)}>
              <span className="label">Dernier trajet</span>
              <span className="value num" style={lastPct !== null ? { color: pctColor(lastPct) } : undefined}>
                {lastPct !== null ? `${lastPct} %` : '—'}
              </span>
              <span className="label">en zone sûre</span>
            </button>
          ) : (
            <div className="card stat">
              <span className="label">Dernier trajet</span>
              <span className="value num">—</span>
              <span className="label">aucun trajet encore</span>
            </div>
          )}
          <div className="card stat">
            <span className="label">Cette semaine</span>
            <span className="value num">{weekCount}</span>
            <span className="label">{weekCount > 1 ? 'trajets' : 'trajet'}</span>
          </div>
        </div>

        <div className="card row">
          <span className="badge-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
            </svg>
          </span>
          <div className="grow">
            <strong>{settings.calibrated ? 'Caméra calibrée' : 'Caméra à calibrer'}</strong>
            <span className="note">
              {settings.calibrated ? 'Refaire si tu changes de support' : '30 secondes, à faire une fois le téléphone fixé'}
            </span>
          </div>
          <button type="button" className="btn btn-small" onClick={onCalibrate}>
            {settings.calibrated ? 'Refaire' : 'Calibrer'}
          </button>
        </div>

        <InstallCard />

        <p className="note">
          La distance est une estimation. Pollen ne remplace pas ta vigilance : garde les yeux sur la route.
        </p>
      </div>
    </section>
  );
}
