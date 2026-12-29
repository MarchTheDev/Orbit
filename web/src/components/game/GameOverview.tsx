import { FolderOpen, RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { openExternal } from '../../services/desktop';
import { revealInExplorer } from '../../services/native';
import { fmtDate, fmtMinutes } from '../../utils/format';
import { HltbCard } from './HltbCard';
import { useGameLookups } from './useGameLookups';
import { storeAppId } from '../../utils/steam';

/** What the game is, how long it takes, and where to read more. */
export function GameOverview({ game, onUpdate, onFindOnSteam }: { game: Game; onUpdate: (patch: Partial<Game>) => void; onFindOnSteam: () => void }) {
  const { details, times } = useGameLookups(game, onUpdate);
  const appId = storeAppId(game);
  const rows: [string, string][] = [
    ['Developer', game.meta?.developer ?? ''],
    ['Released', game.meta?.releaseYear ? String(game.meta.releaseYear) : ''],
    ['Genres', game.meta?.genres?.join(', ') ?? ''],
    ['Longest session', game.longestSecs > 0 ? fmtMinutes(game.longestSecs / 60) : ''],
    ['Added', fmtDate(game.addedAt)],
  ];
  return (
    <div className="orbit-game-columns">
      <section>
        <div className="orbit-section-head">
          <h2>About</h2>
          <button type="button" className="orbit-btn-plain" onClick={details.start} disabled={details.busy}>
            <RefreshCw className={`size-4 ${details.busy ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            {details.busy ? 'Looking up' : 'Look up again'}
          </button>
        </div>
        {game.planned && <p className="orbit-note-line">This game is only planned. Orbit will not look for its files until you own it.</p>}
        {game.hidden && <p className="orbit-note-line">Hidden from the library. You can find it again under Hidden.</p>}
        <p className="orbit-prose">{game.meta?.summary || 'No description yet. Look it up again, or write one in Edit game.'}</p>
        {details.error && <p className="orbit-error-line">{details.error}</p>}
        <dl className="orbit-rows">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
          {game.installDir && (
            <div>
              <dt>Folder</dt>
              <dd>
                <button type="button" className="orbit-path" onClick={() => void revealInExplorer(game.installDir ?? '')} title="Show in the file manager">
                  <span>{game.installDir}</span> <FolderOpen className="size-4 shrink-0" strokeWidth={1.5} />
                </button>
              </dd>
            </div>
          )}
        </dl>
        <div className="orbit-links">
          {appId !== null
            ? <button type="button" onClick={() => void openExternal(`https://steamdb.info/app/${appId}/`)}>SteamDB</button>
            : <button type="button" onClick={onFindOnSteam}>Find on Steam</button>}
          <button type="button" onClick={() => void openExternal(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}`)}>PCGamingWiki</button>
        </div>
      </section>
      <aside>
        <HltbCard game={game} onFetch={times.start} loading={times.busy} error={times.error} />
      </aside>
    </div>
  );
}
