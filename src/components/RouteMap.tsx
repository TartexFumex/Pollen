import { decodeRoute, fmtDistance, layoutRoute, routeStats, type RouteZone } from '../lib/route';

const COLOR: Record<RouteZone, string> = {
  sur: 'var(--safe)',
  attention: 'var(--warn)',
  danger: 'var(--danger)',
  arret: 'var(--muted)',
};

const LABEL: Record<RouteZone, string> = { sur: 'sûre', attention: 'attention', danger: 'danger', arret: 'arrêt' };

/** Carte minimaliste du trajet : le tracé seul, sans fond de carte (marche hors ligne),
 *  chaque tronçon à la couleur de la distance de sécurité. */
export function RouteMap({ route }: { route: number[] | undefined }) {
  const pts = decodeRoute(route);
  const layout = layoutRoute(pts);
  if (!layout) return null;
  const { total, byZone } = routeStats(pts);
  const { width, height, runs, start, end, scale } = layout;
  const parts = (['sur', 'attention', 'danger'] as const)
    .filter((z) => byZone[z] >= 5)
    .map((z) => `${fmtDistance(byZone[z])} en zone ${LABEL[z]}`);
  const label = `Tracé du trajet, ${fmtDistance(total)}${parts.length ? ` : ${parts.join(', ')}` : ''}.`;
  const tooClose = byZone.danger;

  return (
    <div className="card route-card">
      <svg className="route-map" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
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
        <g className="route-scale" transform={`translate(16 ${height - 14})`}>
          <path d={`M0 -5V0H${scale.px}V-5`} fill="none" stroke="var(--muted)" strokeWidth={1.5} />
          <text x={scale.px + 6} y={0} fill="var(--muted)">
            {fmtDistance(scale.meters)}
          </text>
        </g>
      </svg>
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
