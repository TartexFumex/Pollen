import { useEffect, useMemo, useState } from 'react';
import { decodeRoute, fmtDistance, layoutRoute, routeStats, type RouteZone } from '../lib/route';
import { loadTowns, pickLabels, townsAlong, type Town } from '../lib/towns';

const COLOR: Record<RouteZone, string> = {
  sur: 'var(--safe)',
  attention: 'var(--warn)',
  danger: 'var(--danger)',
  arret: 'var(--muted)',
};

const LABEL: Record<RouteZone, string> = { sur: 'sûre', attention: 'attention', danger: 'danger', arret: 'arrêt' };

/** Carte minimaliste du trajet : le tracé seul, sans fond de carte (marche hors ligne),
 *  chaque tronçon à la couleur de la distance de sécurité, et quelques villes traversées
 *  (liste embarquée, chargée à la demande). */
export function RouteMap({ route }: { route: number[] | undefined }) {
  const pts = useMemo(() => decodeRoute(route), [route]);
  const layout = useMemo(() => layoutRoute(pts), [pts]);
  const [towns, setTowns] = useState<Town[] | null>(null);
  const hasRoute = layout !== null;

  useEffect(() => {
    if (!hasRoute) return;
    let alive = true;
    void loadTowns().then((t) => {
      if (alive) setTowns(t);
    });
    return () => {
      alive = false;
    };
  }, [hasRoute]);

  const along = useMemo(() => (layout && towns ? townsAlong(pts, towns) : []), [layout, towns, pts]);
  const labels = useMemo(
    () => (layout ? pickLabels(along, layout.project, layout.width, layout.height) : []),
    [layout, along],
  );

  if (!layout) return null;
  const { total, byZone } = routeStats(pts);
  const { width, height, runs, start, end, scale } = layout;
  const parts = (['sur', 'attention', 'danger'] as const)
    .filter((z) => byZone[z] >= 5)
    .map((z) => `${fmtDistance(byZone[z])} en zone ${LABEL[z]}`);
  // Villes traversées dont le centre sort du cadre (trajet court en ville, par exemple).
  const shown = new Set(labels.map((l) => l.name));
  const others = along.filter((t) => !shown.has(t.name)).slice(0, Math.max(0, 3 - labels.length));
  const names = [...labels.map((l) => l.name), ...others.map((t) => t.name)];
  const via = names.length ? `, en passant par ${names.join(', ')}` : '';
  const label = `Tracé du trajet, ${fmtDistance(total)}${via}${parts.length ? ` : ${parts.join(', ')}` : ''}.`;
  const tooClose = byZone.danger;

  return (
    <div className="card route-card">
      <svg className="route-map" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {labels.map((l) => (
          <circle key={`d${l.name}`} cx={l.x} cy={l.y} r={3} fill="var(--muted)" />
        ))}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {/* Liseré sombre sous le tracé, pour lire les croisements. */}
          {runs.map((r, i) => (
            <polyline key={`o${i}`} points={r.points} stroke="var(--bg)" strokeWidth={9} />
          ))}
          {runs.map((r, i) => (
            <polyline key={i} points={r.points} stroke={COLOR[r.zone]} strokeWidth={5} data-zone={r.zone} />
          ))}
        </g>
        <circle cx={start.x} cy={start.y} r={6} fill="var(--fg)" stroke="var(--bg)" strokeWidth={3} />
        <circle cx={end.x} cy={end.y} r={9} fill="none" stroke="var(--accent)" strokeWidth={3} />
        <circle cx={end.x} cy={end.y} r={4} fill="var(--accent)" />
        <g className="route-towns" aria-hidden="true">
          {labels.map((l) => (
            <text key={l.name} x={l.anchor === 'start' ? l.x + 8 : l.x - 8} y={l.y + 4} textAnchor={l.anchor}>
              {l.name}
            </text>
          ))}
        </g>
        <g className="route-scale" transform={`translate(16 ${height - 14})`}>
          <path d={`M0 -5V0H${scale.px}V-5`} fill="none" stroke="var(--muted)" strokeWidth={1.5} />
          <text x={scale.px + 6} y={0} fill="var(--muted)">
            {fmtDistance(scale.meters)}
          </text>
        </g>
      </svg>
      {others.length > 0 && (
        <p className="note route-via" aria-hidden="true">
          {`Via ${others.map((t) => t.name).join(', ')}`}
        </p>
      )}
      <div className="legend-row route-legend">
        <span>
          <i className="dot" style={{ background: 'var(--fg)' }} />
          Départ
        </span>
        <span>
          <i className="dot" style={{ background: 'var(--accent)' }} />
          Arrivée
        </span>
        <span className="route-total">
          <strong className="num">{fmtDistance(total)}</strong>
          {tooClose >= 5 && <span style={{ color: 'var(--danger)' }}>{` · ${fmtDistance(tooClose)} trop près`}</span>}
        </span>
      </div>
    </div>
  );
}
