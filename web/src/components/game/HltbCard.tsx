import { RefreshCw, Timer } from 'lucide-react';
import type { Game } from '../../types';
import { HltbExtraEstimate } from './HltbExtraEstimate';

/** How far the played time has got towards an estimate, and a word for it. */
function grade(played: number, target: number): { pct: number; word: string } {
  const pct = target > 0 ? (played / target) * 100 : 0;
  if (pct >= 115) return { pct: 100, word: 'Runaway' };
  if (pct >= 90) return { pct, word: 'Finished' };
  if (pct >= 55) return { pct, word: 'Nearly there' };
  if (pct >= 20) return { pct, word: 'Under way' };
  return { pct, word: pct > 0 ? 'Early' : 'Not started' };
}

/** `12h 30m`, or `45m` under an hour. */
function fmtHours(secs: number): string {
  const minutes = Math.floor(secs / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * How long the game takes, and how far into it the player is.
 *
 * Three answers from HowLongToBeat, because "how long is this" depends on what
 * somebody means by finished: the main story alone, the main story with the
 * side content, or everything there is. Each one gets a bar with the played
 * time against it, coloured by how close that is, and the row that is the next
 * one in reach is marked as the goal, so the card says something rather than
 * just listing three numbers.
 */
export function HltbCard({
  game,
  onFetch,
  loading,
  error,
}: {
  game: Game;
  onFetch: () => void;
  loading: boolean;
  /** Why the last lookup came back empty, if it did. */
  error?: string | null;
}) {
  const h = game.hltb;
  const played = game.playSecs / 3600;
  const rows = h
    ? [
        { label: 'Main story', hours: h.main },
        { label: 'Main + extras', hours: h.mainExtra },
        { label: 'Completionist', hours: h.completionist },
      ].filter((r) => r.hours > 0)
    : [];

  return (
    <div className="orbit-hltb">
      <div className="orbit-panelblock-head">
        <h2>
          <Timer className="size-3.5" strokeWidth={1.9} />
          HowLongToBeat
        </h2>
        <button className="orbit-btnquiet" onClick={onFetch} disabled={loading}>
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Fetching…' : h ? 'Refresh' : 'Fetch'}
        </button>
      </div>

      {!h ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">No times yet. Orbit fetches these by itself when a game is added.</p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xs text-muted">Played</span>
            <span className="tabular-nums text-sm font-semibold">{fmtHours(game.playSecs)}</span>
          </div>

          {rows.map((r) => {
            const g = grade(played, r.hours);
            return (
              // Just the three rows. Which one is next is not marked: a box
              // drawn around one of them read as a selection to be made rather
              // than as a comparison to be read.
              <div key={r.label}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-muted">{r.label}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="tabular-nums font-semibold">{r.hours}h</span>
                    <span className="w-10 text-right tabular-nums text-[11px] text-muted" title={g.word}>
                      {Math.round(g.pct)}%
                    </span>
                  </span>
                </div>
                <div
                  className="orbit-rail"
                  title={`${g.word}: ${fmtHours(game.playSecs)} of ${r.hours}h`}
                >
                  <span style={{ width: `${Math.max(g.pct, played > 0 ? 2 : 0)}%` }} />
                </div>
              </div>
            );
          })}

          <HltbExtraEstimate hours={h.mainExtra} className="border-t border-line/70 pt-2.5" />

          {/* A game played past every estimate is worth saying plainly: the
              numbers are other people's averages, not a rule. */}
          {played > 0 && rows.length > 0 && played > Math.max(...rows.map((r) => r.hours)) && (
            <p className="text-[11px] text-emerald-400">
              Past every estimate, by {Math.round(played - rows[rows.length - 1].hours)}h.
            </p>
          )}
        </div>
      )}

      {h?.source === 'estimate' && (
        <p className="mt-2 text-[11px] text-muted">Estimated: the real lookup needs the desktop app.</p>
      )}
      {error && <p className="mt-2 text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
