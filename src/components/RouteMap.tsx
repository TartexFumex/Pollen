import { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import { decodeRoute, fmtDistance, layoutRoute, routeStats, type RouteZone } from '../lib/route';
import { loadTowns, pickLabels, townsAlong, type Town } from '../lib/towns';

const COLOR: Record<RouteZone, string> = {
  sur: 'var(--safe)',
  attention: 'var(--warn)',
  danger: 'var(--danger)',
  arret: 'var(--muted)',
};

/** Minimal trip map: the route alone, with no base map (works offline),
 *  each segment in the color of its safe-distance zone, plus a few towns passed through
 *  (bundled list, loaded on demand). */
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
    .map((z) => t.map.inZone(fmtDistance(byZone[z]), t.map.zone[z]));
  // Towns passed through whose center is outside the frame (a short trip in town, for example).
  const shown = new Set(labels.map((l) => l.name));
  const others = along.filter((t) => !shown.has(t.name)).slice(0, Math.max(0, 3 - labels.length));
  const names = [...labels.map((l) => l.name), ...others.map((t) => t.name)];
  const label = t.map.label(fmtDistance(total), names, parts);
  const tooClose = byZone.danger;

  return (
    <div className="card route-card">
      <svg className="route-map" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {labels.map((l) => (
          <circle key={`d${l.name}`} cx={l.x} cy={l.y} r={3} fill="var(--muted)" />
        ))}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {/* Dark edge under the route, so crossings stay readable. */}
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
          {t.map.via(others.map((o) => o.name))}
        </p>
      )}
      <div className="legend-row route-legend">
        <span>
          <i className="dot" style={{ background: 'var(--fg)' }} />
          {t.map.start}
        </span>
        <span>
          <i className="dot" style={{ background: 'var(--accent)' }} />
          {t.map.end}
        </span>
        <span className="route-total">
          <strong className="num">{fmtDistance(total)}</strong>
          {tooClose >= 5 && <span style={{ color: 'var(--danger)' }}>{` · ${t.map.tooClose(fmtDistance(tooClose))}`}</span>}
        </span>
      </div>
    </div>
  );
}
