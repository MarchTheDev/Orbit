import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Game, GameStatus, Session, Settings } from '../../types';
import { listSessions } from '../../services/native';
import { fmtMinutes } from '../../utils/format';
import { onBacklogPage } from '../../utils/library';
import { Cover } from '../ui/Cover';
import { HeadStat, PageHead } from '../ui/Page';
import {
  DAY, OTHER_SERIES_COLOUR, PERIOD_LABEL, buildBins, dayKey, fmtAxisTick, isDailyPeriod, niceAxisCeiling,
  periodStart, seriesColour, startOfDay, type Bin, type Period,
} from './playtimeBins';

const STATUS_COLOUR: Record<GameStatus, string> = {
  playing: '#5fc99a',
  completed: 'var(--c-accent)',
  dropped: 'var(--c-muted)',
  backlog: 'var(--c-accent2)',
};
/** A panel of the page: a title, a line about it, and whatever it holds. */
function SectionPanel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="orbit-stats-panel">
      <div className="orbit-stats-panel-head">
        <h2>{title}</h2>
        {note && <span>{note}</span>}
      </div>
      {children}
    </section>
  );
}
/** How much was played, what it was, and when. */
export function ActivityOverview({
  games,
  allGames,
  settings,
  onOpenGame,
}: {
  /** The library as the app reads it, live session included. */
  games: Game[];
  allGames: Game[];
  settings: Settings;
  onOpenGame: (id: string) => void;
}) {
  const [period, setPeriod] = useState<Period>('month');
  /** A new pick from the backlog each time the page is opened. */
  const [playNextSeed] = useState(() => Math.floor(Math.random() * 233280));
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loaded, setLoaded] = useState(false);

  // The library is passed live, so playtime ticks every second while a game
  // runs. The session list only changes when a session ends, which the count
  // catches; keying the fetch on the games array itself read five thousand
  // rows once a second.
  const sessionCount = games.reduce((sum, game) => sum + game.sessionCount, 0);

  useEffect(() => {
    let alive = true;
    void listSessions(5000, 0)
      .then((rows) => {
        if (alive) setSessions(rows);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [sessionCount]);
  const now = Date.now() / 1000;
  const byGame = useMemo(() => new Map(games.map((game) => [game.id, game])), [games]);
  const { bins, topIds } = useMemo(() => buildBins(sessions, period, now), [sessions, period, now]);
  const since = periodStart(period, now);
  const inPeriod = useMemo(() => sessions.filter((row) => row.startedAt >= since), [sessions, since]);

  const totalSecs = inPeriod.reduce((sum, row) => sum + row.durationSecs, 0);
  const days = new Set(inPeriod.map((row) => dayKey(row.startedAt)));
  const perGame = new Map<string, number>();
  for (const row of inPeriod) perGame.set(row.gameId, (perGame.get(row.gameId) ?? 0) + row.durationSecs);
  const ranked = [...perGame.entries()]
    .map(([id, secs]) => ({ game: byGame.get(id), secs }))
    .filter((row): row is { game: Game; secs: number } => Boolean(row.game))
    .sort((a, b) => b.secs - a.secs);

  // Every day with a session, for the streak. A streak that ended yesterday
  // still counts until today is over.
  const allDays = new Set(sessions.map((row) => startOfDay(row.startedAt)));
  let streak = 0;
  let cursor = startOfDay(now);
  if (!allDays.has(cursor)) cursor -= DAY;
  while (allDays.has(cursor)) {
    streak += 1;
    cursor -= DAY;
  }

  const longest = sessions.reduce((best, row) => Math.max(best, row.durationSecs), 0);
  const activeDays = sessions.length > 0
    ? Math.round((now - Math.min(...sessions.map((row) => row.startedAt))) / DAY) + 1
    : 0;
  const [hoveredBinKey, setHoveredBinKey] = useState<string | null>(null);
  const [hoveredGameId, setHoveredGameId] = useState<string | null>(null);
  const [pinnedGameId, setPinnedGameId] = useState<string | null>(null);

  useEffect(() => {
    setHoveredBinKey(null);
    setHoveredGameId(null);
    setPinnedGameId(null);
  }, [period]);

  useEffect(() => {
    if (!pinnedGameId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.body.dataset.orbitViewerOpen === 'true' || document.querySelector('[role="dialog"], [data-overlay-hit="1"]')) return;
      e.preventDefault();
      setPinnedGameId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinnedGameId]);

  const busiest = bins.reduce<Bin | null>((best, bin) => (!best || bin.total > best.total ? bin : best), null);
  const maxTotal = Math.max(1, ...bins.map((bin) => bin.total));
  const axisCeiling = niceAxisCeiling(maxTotal);
  const hasData = bins.some((bin) => bin.total > 0);
  const focusGameId = hoveredGameId ?? pinnedGameId;
  const activeBin = hoveredBinKey ? bins.find((b) => b.key === hoveredBinKey) ?? null : null;
  const topGames = [...games].filter((game) => game.playSecs > 0).sort((a, b) => b.playSecs - a.playSecs).slice(0, 8);
  const shapeGames = games.filter((game) => !game.planned);
  const statusCounts: Record<GameStatus, number> = { playing: 0, completed: 0, dropped: 0, backlog: 0 };
  for (const game of shapeGames) statusCounts[game.status] += 1;
  const librarySize = Math.max(1, shapeGames.length);
  const hours = totalSecs / 3600;

  const syncBacklog = settings.syncBacklog === true;
  const backlogOn = settings.backlogOn ?? [];
  const backlogOff = settings.backlogOff ?? [];

  return (
    <div className="orbit-page">
      <PageHead
        title="Overview"
        meta={
          <>
            <HeadStat value={`${Math.round(games.reduce((sum, game) => sum + game.playSecs, 0) / 3600)}h`} label="in the library" />
            <HeadStat value={games.filter((game) => game.sessionCount > 0).length} label="games played" />
          </>
        }
      />
      {/* The period is a property of the whole page, not of one chart, so it
          sits in the header where every panel below can see it. */}
      <div className="orbit-statsbar">
        <div className="orbit-period" role="group" aria-label="How far back to count">
          {([
            ['week', '7 days'],
            ['fortnight', '14 days'],
            ['month', '30 days'],
            ['year', 'Year'],
            ['all', 'All time'],
          ] as const).map(([id, label]) => (
            <button key={id} aria-pressed={period === id} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
        <span className="orbit-statsbar-lede">
          {loaded
            ? `${PERIOD_LABEL[period]} · ${inPeriod.length} ${inPeriod.length === 1 ? 'session' : 'sessions'} across ${days.size} ${days.size === 1 ? 'day' : 'days'}`
            : 'Reading sessions…'}
        </span>
      </div>

      {/* Four numbers, said plainly. The hero picture is behind the page
          rather than under the numbers: a blurred cover the size of a panel
          was decoration that made the one number on it harder to read. */}
      <section className="orbit-figures">
        <div className="orbit-figure is-lead">
          <p className="orbit-figure-label">Played {PERIOD_LABEL[period]}</p>
          <p className="orbit-figure-value">
            {hours >= 1 ? Math.floor(hours).toLocaleString() : Math.max(0, Math.floor(totalSecs / 60)).toLocaleString()}
            <small>{hours >= 1 ? 'hours' : 'minutes'}</small>
          </p>
          <p className="orbit-figure-foot">
            {hours >= 1 && Math.round((totalSecs % 3600) / 60) >= 1
              ? `and ${Math.round((totalSecs % 3600) / 60)} minutes more`
              : inPeriod.length > 0 ? 'Nothing over the hour yet' : 'Nothing tracked yet'}
          </p>
        </div>
        <div className="orbit-figure">
          <p className="orbit-figure-label">Sessions</p>
          <p className="orbit-figure-value">{inPeriod.length.toLocaleString()}</p>
          <p className="orbit-figure-foot">
            {sessions.length > 0
              ? `${fmtMinutes(Math.round(sessions.reduce((sum, row) => sum + row.durationSecs, 0) / sessions.length / 60))} on average`
              : 'No sessions yet'}
          </p>
        </div>
        <div className="orbit-figure">
          <p className="orbit-figure-label">Most played</p>
          {ranked[0] ? (
            <>
              <p className="orbit-figure-game">
                <span className="orbit-figure-gameart"><Cover game={ranked[0].game} className="size-full" fit="cover" /></span>
                <span className="min-w-0">
                  <b className="truncate">{ranked[0].game.title}</b>
                  <em>{fmtMinutes(ranked[0].secs / 60)}</em>
                </span>
              </p>
              <p className="orbit-figure-foot">{inPeriod.length > 0 ? `${Math.round((ranked[0].secs / Math.max(1, totalSecs)) * 100)}% of the period` : ''}</p>
            </>
          ) : (
            <p className="orbit-figure-value is-quiet">-</p>
          )}
        </div>
      </section>

      <SectionPanel
        title={isDailyPeriod(period) ? 'Playtime by day' : period === 'year' ? 'Playtime by month' : 'Playtime by year'}
        note={
          busiest && busiest.total > 0
            ? `Busiest ${busiest.label} · ${fmtMinutes(busiest.total / 60)}`
            : loaded ? 'Nothing tracked yet' : 'Reading sessions…'
        }
      >
        {!hasData ? (
          <p className="orbit-chart-empty">{loaded ? 'Nothing tracked in this period. Play something, or widen the period.' : 'Reading sessions…'}</p>
        ) : (
          <div className="orbit-activity" data-period={period}>
            {/* Summary / live hover inspector: shows period totals at rest, and exact per-game breakdown when inspecting any bar */}
            <div className="orbit-activity-inspector">
              {activeBin ? (
                <div className="orbit-activity-inspect-row">
                  <div className="orbit-activity-inspect-head">
                    <span className="orbit-activity-inspect-when">{activeBin.label}</span>
                    <span className="orbit-activity-inspect-total">
                      {activeBin.total > 0 ? fmtMinutes(activeBin.total / 60) : 'No sessions'}
                    </span>
                  </div>
                  {activeBin.parts.length > 0 && (
                    <div className="orbit-activity-inspect-parts">
                      {[...activeBin.parts].sort((a, b) => b.secs - a.secs).map((part) => {
                        const g = part.id === 'other' ? undefined : byGame.get(part.id);
                        const col = seriesColour(part.id, topIds);
                        return (
                          <span key={part.id} className="orbit-activity-inspect-chip">
                            <i className="orbit-activity-dot" style={{ background: col }} />
                            {g && (
                              <span className="orbit-activity-miniart">
                                <Cover game={g} className="size-full" fit="cover" />
                              </span>
                            )}
                            <span className="truncate max-w-[14rem] font-semibold text-fg">
                              {part.id === 'other' ? 'Other games' : g?.title ?? 'Unknown game'}
                            </span>
                            <span className="orbit-num font-medium text-muted">{fmtMinutes(part.secs / 60)}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="orbit-playtime-summary !mb-0">
                  <span><b>{fmtMinutes(totalSecs / 60)}</b> total</span>
                  <span><b>{bins.filter((b) => b.total > 0).length}</b> active {isDailyPeriod(period) ? 'days' : period === 'year' ? 'months' : 'years'}</span>
                  <span><b>{fmtMinutes((totalSecs / Math.max(1, bins.filter((b) => b.total > 0).length)) / 60)}</b> avg per active {isDailyPeriod(period) ? 'day' : period === 'year' ? 'month' : 'year'}</span>
                  {focusGameId && (
                    <span className="text-fg font-medium">
                      Highlighting {focusGameId === 'other' ? 'Other games' : byGame.get(focusGameId)?.title ?? 'game'}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Stacked bar chart: Y-axis scale + horizontal gridlines + stacked per-game segments */}
            <div
              className="orbit-activity-stage"
              role="img"
              aria-label={`Stacked playtime bar chart ${PERIOD_LABEL[period]}`}
              onMouseLeave={() => setHoveredBinKey(null)}
            >
              <div className="orbit-activity-yaxis" aria-hidden>
                <span>{fmtAxisTick(axisCeiling)}</span>
                <span>{fmtAxisTick(axisCeiling / 2)}</span>
                <span>0</span>
              </div>

              <div className="orbit-activity-plot">
                <div className="orbit-activity-gridlines" aria-hidden>
                  <span />
                  <span />
                  <span />
                </div>

                <div
                  className="orbit-activity-bars"
                  style={{ gridTemplateColumns: `repeat(${bins.length}, minmax(0, 1fr))` }}
                >
                  {bins.map((bin, idx) => {
                    const totalPct = bin.total > 0 ? Math.min(100, Math.max(3, (bin.total / axisCeiling) * 100)) : 0;
                    const isHovered = hoveredBinKey === bin.key;
                    const showTick =
                      period === 'week' ||
                      (period === 'fortnight' && (idx === 0 || idx === bins.length - 1 || idx % 2 === 1)) ||
                      (period === 'month' && (idx === 0 || idx === bins.length - 1 || bin.shortLabel.includes(' ') || idx % 5 === 4)) ||
                      period === 'year' ||
                      period === 'all';
                    return (
                      <button
                        key={bin.key}
                        type="button"
                        className={`orbit-activity-col ${isHovered ? 'is-hovered' : ''} ${bin.isToday ? 'is-today' : ''}`}
                        onMouseEnter={() => setHoveredBinKey(bin.key)}
                        onFocus={() => setHoveredBinKey(bin.key)}
                        onBlur={() => setHoveredBinKey(null)}
                        onClick={() => {
                          const topPart = [...bin.parts].sort((a, b) => b.secs - a.secs)[0];
                          if (topPart && topPart.id !== 'other' && byGame.has(topPart.id)) {
                            onOpenGame(topPart.id);
                          }
                        }}
                        aria-label={`${bin.label}: ${bin.total > 0 ? fmtMinutes(bin.total / 60) : 'no sessions'}`}
                      >
                        <span className="orbit-activity-track">
                          {bin.total > 0 ? (
                            <span className="orbit-activity-stack" style={{ height: `${totalPct}%` }}>
                              {bin.parts.map((part) => {
                                const sharePct = (part.secs / Math.max(1, bin.total)) * 100;
                                const dimmed = focusGameId !== null && focusGameId !== part.id;
                                return (
                                  <span
                                    key={part.id}
                                    className={`orbit-activity-seg ${dimmed ? 'is-dimmed' : ''}`}
                                    style={{
                                      height: `${sharePct}%`,
                                      background: seriesColour(part.id, topIds),
                                    }}
                                  />
                                );
                              })}
                            </span>
                          ) : (
                            <span className="orbit-activity-zero" />
                          )}
                        </span>
                        <span className={`orbit-activity-tick ${showTick ? 'is-shown' : ''}`}>
                          {showTick ? bin.shortLabel : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Interactive game legend: distinct color swatch + mini cover + title + duration; hover or click to isolate */}
            {topIds.length > 0 && (
              <div className="orbit-activity-legend" role="group" aria-label="Games in chart">
                {topIds.map((id) => {
                  const g = byGame.get(id);
                  const secs = perGame.get(id) ?? 0;
                  const col = seriesColour(id, topIds);
                  const isPinned = pinnedGameId === id;
                  const isDimmed = focusGameId !== null && focusGameId !== id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isPinned}
                      onMouseEnter={() => setHoveredGameId(id)}
                      onMouseLeave={() => setHoveredGameId(null)}
                      onClick={() => setPinnedGameId((cur) => (cur === id ? null : id))}
                      className={`orbit-activity-legend-btn ${isPinned ? 'is-pinned' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
                      title="Hover or click to highlight this game across the chart"
                    >
                      <i className="orbit-activity-dot" style={{ background: col }} />
                      {g && (
                        <span className="orbit-activity-miniart">
                          <Cover game={g} className="size-full" fit="cover" />
                        </span>
                      )}
                      <span className="truncate max-w-[13rem] font-semibold">{g?.title ?? 'Another game'}</span>
                      <span className="orbit-num font-medium opacity-75">{fmtMinutes(secs / 60)}</span>
                    </button>
                  );
                })}
                {bins.some((bin) => bin.parts.some((part) => part.id === 'other')) && (
                  <button
                    type="button"
                    aria-pressed={pinnedGameId === 'other'}
                    onMouseEnter={() => setHoveredGameId('other')}
                    onMouseLeave={() => setHoveredGameId(null)}
                    onClick={() => setPinnedGameId((cur) => (cur === 'other' ? null : 'other'))}
                    className={`orbit-activity-legend-btn ${pinnedGameId === 'other' ? 'is-pinned' : ''} ${focusGameId !== null && focusGameId !== 'other' ? 'is-dimmed' : ''}`}
                  >
                    <i className="orbit-activity-dot" style={{ background: OTHER_SERIES_COLOUR }} />
                    <span>Other games</span>
                  </button>
                )}
                {pinnedGameId && (
                  <button
                    type="button"
                    onClick={() => setPinnedGameId(null)}
                    className="orbit-activity-legend-clear"
                    title="Clear highlighted game (Esc)"
                  >
                    Show all
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </SectionPanel>

      <div className="orbit-stats-split">
        <SectionPanel title="Something to play next" note="From your backlog - shuffled each time you open this page">
          {(() => {
            const pool = allGames.filter((game) =>
              onBacklogPage(game, syncBacklog, backlogOn, backlogOff),
            );
            if (pool.length === 0) {
              return (
                <p className="orbit-panel-empty">
                  Nothing in the backlog. Add a game to the Backlog and it will appear here for a quick pick.
                </p>
              );
            }
            void playNextSeed;
            const shuffled = (() => {
              const arr = [...pool];
              // Seeded shuffle using playNextSeed for stability across renders
              let seed = playNextSeed * 9301 + 49297;
              const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
              for (let index = arr.length - 1; index > 0; index -= 1) {
                const other = Math.floor(rand() * (index + 1));
                const tmp = arr[index];
                arr[index] = arr[other];
                arr[other] = tmp;
              }
              return arr;
            })();
            return (
              <ul className="orbit-playnext">
                {shuffled.slice(0, 4).map((game) => (
                  <li key={game.id}>
                    <button type="button" onClick={() => onOpenGame(game.id)}>
                      <span className="orbit-playnext-art"><Cover game={game} className="size-full" fit="cover" /></span>
                      <span className="min-w-0">
                        <b className="truncate">{game.title}</b>
                        <em>
                          {[game.meta?.genres?.[0], game.meta?.releaseYear].filter(Boolean).join(' · ') || 'In the backlog'}
                        </em>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            );
          })()}
        </SectionPanel>

        <SectionPanel title="The shape of the library" note={`${shapeGames.length} games`}>
          <div className="orbit-statusbar" aria-hidden>
            {(Object.keys(statusCounts) as GameStatus[]).map((status) => (
              <i
                key={status}
                style={{ width: `${(statusCounts[status] / librarySize) * 100}%`, background: STATUS_COLOUR[status] }}
              />
            ))}
          </div>
          <div className="orbit-statuslegend">
            {(Object.keys(statusCounts) as GameStatus[]).map((status) => (
              <span key={status}>
                <i style={{ background: STATUS_COLOUR[status] }} />
                {status === 'backlog' ? 'In the backlog' : status === 'playing' ? 'Playing' : status === 'completed' ? 'Completed' : 'Dropped'}
                <b>{statusCounts[status]}</b>
              </span>
            ))}
            <span>
              {shapeGames.filter((game) => game.favorite).length} favorites
            </span>
          </div>
          <div className="orbit-stats-facts">
            <p>Longest session <b>{longest > 0 ? fmtMinutes(longest / 60) : '-'}</b></p>
            <p>Tracked for <b>{activeDays > 0 ? `${activeDays} days` : 'no time yet'}</b></p>
            <p>Games played <b>{games.filter((game) => game.sessionCount > 0).length}</b></p>
          </div>
        </SectionPanel>
      </div>

      {topGames.length > 0 && (
        <SectionPanel title="Most played" note="Click a cover to open the game">
          <div className="orbit-topgames">
            {topGames.map((game) => (
              <button key={game.id} className="orbit-topgame" onClick={() => onOpenGame(game.id)} title={`Open ${game.title}`}>
                <Cover game={game} className="orbit-cover aspect-[2/3] w-full" loading="lazy" />
                <b>{game.title}</b>
                <span>{fmtMinutes(game.playSecs / 60)}</span>
              </button>
            ))}
          </div>
        </SectionPanel>
      )}
    </div>
  );
}
