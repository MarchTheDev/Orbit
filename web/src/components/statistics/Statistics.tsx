import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { STATUS_OPTIONS } from '../../data/status';
import { listSessions } from '../../services/native';
import type { Game, Session } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { START_LABELS, startOf } from '../../utils/libraryQuery';
import { binSessions, PERIODS, rankGames, type Period } from '../../utils/playtime';
import { Cover } from '../ui/Cover';
import { PageHead } from '../ui/Page';
import { Stars } from '../ui/Stars';
import { PlayChart } from './PlayChart';

const EVERYTHING = 20_000;
const ROWS = 8;
const hours = (secs: number) => (secs < 3600 ? fmtMinutes(secs / 60) : `${Math.round(secs / 3600).toLocaleString()} h`);

/** How much was played, what it was, and when. */
export function Statistics({ games, onOpenGame }: { games: Game[]; onOpenGame: (id: string) => void }) {
  const [period, setPeriod] = useState<Period>('month');
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  // Playtime ticks every second while a game runs, but the list of sessions
  // only changes when one ends, and the count says when that is.
  const recorded = games.reduce((sum, game) => sum + game.sessionCount, 0);
  useEffect(() => {
    let current = true;
    void listSessions(EVERYTHING, 0)
      .catch(() => [])
      .then((rows) => {
        if (current) setSessions(rows);
      });
    return () => {
      current = false;
    };
  }, [recorded]);

  const { said, unit } = PERIODS.find((option) => option.value === period)!;
  const bins = useMemo(() => binSessions(sessions ?? [], period), [sessions, period]);
  const ranked = useMemo(() => rankGames(bins), [bins]);
  const byId = useMemo(() => new Map(games.map((game) => [game.id, game])), [games]);
  const titles = useMemo(() => new Map(games.map((game) => [game.id, game.title])), [games]);

  const total = bins.reduce((sum, bin) => sum + bin.total, 0);
  const busiest = bins.reduce((best, bin) => (bin.total > best.total ? bin : best), bins[0]);
  const active = bins.filter((bin) => bin.total > 0).length;
  const shelf = games.filter((game) => !game.planned);
  const longest = Math.max(0, ...(sessions ?? []).map((row) => row.durationSecs));

  const summary = sessions === null
    ? 'Reading your sessions'
    : total === 0
      ? `Nothing played ${said}`
      : `Played ${said}, on ${active} ${active === 1 ? unit : `${unit}s`}. ${busiest.label} was the busiest.`;

  const allTime = [...games].filter((game) => game.playSecs > 0).sort((a, b) => b.playSecs - a.playSecs).slice(0, ROWS);
  const rated = shelf.filter((game) => game.myRating).sort((a, b) => b.myRating! - a.myRating! || b.playSecs - a.playSecs);
  const starts = Object.entries(START_LABELS)
    .map(([id, label]) => ({ label, secs: shelf.filter((game) => startOf(game) === id).reduce((sum, game) => sum + game.playSecs, 0) }))
    .filter(({ secs }) => secs > 0)
    .sort((a, b) => b.secs - a.secs);

  return (
    <div className="orbit-page">
      <PageHead title={total >= 3600 ? `${Math.round(total / 3600).toLocaleString()} ${total < 5400 ? 'hour' : 'hours'}` : total > 0 ? fmtMinutes(total / 60) : 'Statistics'} meta={<span>{summary}</span>}>
        <div className="orbit-segmented" role="group" aria-label="How far back to count">
          {PERIODS.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={value === period} onClick={() => setPeriod(value)}>{label}</button>
          ))}
        </div>
      </PageHead>

      {total > 0 && <PlayChart key={period} bins={bins} unit={unit} titles={titles} focus={focus} />}

      <div className="orbit-stats-columns">
        {ranked.length > 0 && (
          <Ranking title={`Most played ${said}`}>
            {ranked.slice(0, ROWS).map(([id, secs]) => {
              const game = byId.get(id);
              return game && <GameRow key={id} game={game} secs={secs} top={ranked[0][1]} onOpen={onOpenGame} onFocus={setFocus} />;
            })}
          </Ranking>
        )}
        <Ranking title="Most played, all time">
          {allTime.map((game) => <GameRow key={game.id} game={game} secs={game.playSecs} top={allTime[0].playSecs} onOpen={onOpenGame} onFocus={setFocus} />)}
        </Ranking>
        <div>
          {rated.length > 0 && (
            <Ranking title="Your highest rated">
              {rated.slice(0, 5).map((game) => (
                <li key={game.id} className="orbit-factrow">
                  <button type="button" className="orbit-factlink" onClick={() => onOpenGame(game.id)}>{game.title}</button>
                  <Stars rating={game.myRating!} />
                </li>
              ))}
            </Ranking>
          )}
          <Ranking title="Where you play">
            {starts.map(({ label, secs }) => <li key={label} className="orbit-factrow"><span>{label}</span><b>{hours(secs)}</b></li>)}
          </Ranking>
          <Ranking title="Your library">
            {STATUS_OPTIONS.map(({ value, label }) => (
              <li key={value} className="orbit-factrow"><span>{label}</span><b>{shelf.filter((game) => game.status === value).length}</b></li>
            ))}
            <li className="orbit-factrow"><span>Favorites</span><b>{shelf.filter((game) => game.favorite).length}</b></li>
            {rated.length > 0 && <li className="orbit-factrow"><span>Average of your {rated.length} {rated.length === 1 ? 'rating' : 'ratings'}</span><b>{(rated.reduce((sum, game) => sum + game.myRating!, 0) / rated.length / 2).toFixed(1)}</b></li>}
            <li className="orbit-factrow"><span>Longest session</span><b>{longest > 0 ? fmtMinutes(longest / 60) : 'None yet'}</b></li>
          </Ranking>
        </div>
      </div>
    </div>
  );
}

function Ranking({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="orbit-ranking">
      <h2 className="orbit-title-2">{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

/** One game with its share of the most played one. Pointing at it marks it on the chart. */
function GameRow({ game, secs, top, onOpen, onFocus }: { game: Game; secs: number; top: number; onOpen: (id: string) => void; onFocus: (id: string | null) => void }) {
  return (
    <li data-orbit-game={game.id}>
      <button
        type="button"
        className="orbit-rankrow"
        onClick={() => onOpen(game.id)}
        onPointerEnter={() => onFocus(game.id)}
        onPointerLeave={() => onFocus(null)}
        onFocus={() => onFocus(game.id)}
        onBlur={() => onFocus(null)}
      >
        <Cover game={game} className="orbit-rankrow-cover" />
        <strong>{game.title}</strong>
        <span>{hours(secs)}</span>
        <i style={{ width: `${(secs / Math.max(1, top)) * 100}%` }} />
      </button>
    </li>
  );
}
