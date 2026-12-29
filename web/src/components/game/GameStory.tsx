import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { GameFacts } from './GameFacts';
import { StoryBar } from './StoryBar';
import { useGameLookups } from './useGameLookups';

/** How far you are, where the game stands with you, and what it is. */
export function GameStory({ game, liveSecs, onUpdate }: { game: Game; liveSecs: number; onUpdate: (patch: Partial<Game>) => void }) {
  const { details, times } = useGameLookups(game, onUpdate);
  return (
    <>
      <StoryBar game={game} liveSecs={liveSecs} busy={times.busy} error={times.error} onLookUp={times.start} />
      <GameFacts game={game} liveSecs={liveSecs} onStatus={(status) => onUpdate({ status })} />
      {game.planned && <p className="orbit-quiet">This game is only planned. Orbit will not look for its files until you own it.</p>}
      {game.hidden && <p className="orbit-quiet">Hidden from the library. You can find it again under Hidden.</p>}
      <p className="orbit-prose">{game.meta?.summary || 'No description yet. Look it up, or write one in Edit.'}</p>
      <button type="button" className="orbit-btn-plain orbit-flush" onClick={details.start} disabled={details.busy}>
        <RefreshCw className={`size-4 ${details.busy ? 'animate-spin' : ''}`} strokeWidth={1.5} />
        {details.busy ? 'Looking up' : 'Look up details again'}
      </button>
      {details.error && <p className="orbit-error-line">{details.error}</p>}
    </>
  );
}
