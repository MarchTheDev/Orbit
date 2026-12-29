import { useMemo, useState } from 'react';
import type { Game, GameLog } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { Cover } from '../ui/Cover';
import { Markdown } from '../ui/Markdown';

const STEP = 40;

function dateOf(unixSeconds: number): string {
  if (unixSeconds <= 0) return 'No date';
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** What was written about every game, newest first. */
export function JournalFeed({ logs, games, onOpen }: { logs: GameLog[]; games: Game[]; onOpen: (id: string) => void }) {
  const [limit, setLimit] = useState(STEP);
  const byId = useMemo(() => new Map(games.map((game) => [game.id, game])), [games]);
  const shown = useMemo(
    () => logs.filter((log) => byId.has(log.gameId)).sort((a, b) => b.at - a.at || b.id - a.id),
    [logs, byId],
  );
  if (shown.length === 0) {
    return (
      <div className="orbit-empty">
        <strong>Nothing written yet</strong>
        <span>Write a note about something you finished, tried or want to remember.</span>
      </div>
    );
  }
  return (
    <>
      <ol className="orbit-feed">
        {shown.slice(0, limit).map((log) => {
          const game = byId.get(log.gameId)!;
          const run = log.playthroughName && log.playthroughName !== 'Main' ? log.playthroughName : null;
          return (
            <li key={log.id}>
              <button type="button" onClick={() => onOpen(game.id)} aria-label={`Open the journal of ${game.title}`}>
                <Cover game={game} className="orbit-feed-cover" />
              </button>
              <article>
                <h2 className="orbit-title-2">{game.title}</h2>
                <p>{log.note || 'A moment without words'}</p>
                {log.details && <Markdown text={log.details} className="orbit-feed-details" />}
                <small>{[dateOf(log.at), run, log.secs > 0 && `${fmtMinutes(log.secs / 60)} in`].filter(Boolean).join(', ')}</small>
              </article>
            </li>
          );
        })}
      </ol>
      {shown.length > limit && <button type="button" className="orbit-btn-solid" onClick={() => setLimit(limit + STEP)}>Show more</button>}
    </>
  );
}
