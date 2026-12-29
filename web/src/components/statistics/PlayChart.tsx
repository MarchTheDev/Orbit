import { useState } from 'react';
import { cn } from '../../utils/cn';
import { fmtMinutes } from '../../utils/format';
import type { Bin } from '../../utils/playtime';

/** Hours in as few characters as fit over a bar. */
function short(secs: number): string {
  if (secs <= 0) return '';
  const hours = secs / 3600;
  return hours < 1 ? `${Math.max(1, Math.round(secs / 60))}m` : hours < 10 ? `${Number(hours.toFixed(1))}` : `${Math.round(hours)}`;
}

/**
 * Time played, one bar for each day, month or year.
 *
 * Only the busiest bar is coloured. Choosing a game fills in its share of every
 * bar instead, so the two never have to be told apart by colour.
 */
export function PlayChart({ bins, unit, titles, focus }: { bins: Bin[]; unit: string; titles: Map<string, string>; focus: string | null }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...bins.map((bin) => bin.total));
  const crowded = bins.length > 20;
  const shown = at === null ? null : bins[at];
  const parts = shown ? [...shown.byGame].sort((a, b) => b[1] - a[1]) : [];

  return (
    <div className="orbit-chart" role="group" aria-label={`Hours played by ${unit}`} onPointerLeave={() => setAt(null)}>
      <ol>
        {bins.map((bin, index) => {
          const share = focus ? (bin.byGame.get(focus) ?? 0) / Math.max(1, bin.total) : 0;
          return (
            <li key={bin.start} className={cn(!focus && bin.total === top && 'is-top', index === at && 'is-open')}>
              <button
                type="button"
                aria-label={`${bin.label}, ${bin.total > 0 ? fmtMinutes(bin.total / 60) : 'nothing played'}`}
                onPointerEnter={() => setAt(index)}
                onFocus={() => setAt(index)}
                onBlur={() => setAt(null)}
              >
                <span className="orbit-chart-value">{crowded && bin.total !== top && index !== at ? '' : short(bin.total)}</span>
                <span className="orbit-chart-bar" style={{ height: `${(bin.total / top) * 100}%` }}>
                  {share > 0 && <i style={{ height: `${share * 100}%` }} />}
                </span>
                <span className="orbit-chart-name">{crowded && (bins.length - 1 - index) % 3 !== 0 ? '' : bin.short}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p aria-live="polite">
        {shown ? (
          <>
            <b>{shown.label}</b>
            {parts.length === 0
              ? <span>Nothing played</span>
              : parts.slice(0, 4).map(([id, secs]) => <span key={id}>{titles.get(id) ?? 'A removed game'} <b>{fmtMinutes(secs / 60)}</b></span>)}
            {parts.length > 4 && <span>and {parts.length - 4} more</span>}
          </>
        ) : (
          <span>Point at a bar for what was played</span>
        )}
      </p>
    </div>
  );
}
