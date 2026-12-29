import type { Game } from '../../types';
import { Cover } from '../ui/Cover';

/**
 * Covers to choose from, as one row or as a grid.
 *
 * Moving onto a cover chooses it, so the page behind follows. A press from a
 * controller or the keyboard then acts on it, and so does a second click.
 */
export function TvCovers({
  games,
  selectedId,
  runningId,
  grid,
  named,
  onSelect,
  onPress,
}: {
  games: readonly Game[];
  selectedId: string | null;
  runningId: string | null;
  grid?: boolean;
  /** Write the title under each cover. */
  named?: boolean;
  onSelect: (id: string) => void;
  onPress: (game: Game) => void;
}) {
  return (
    <div className={grid ? 'orbit-tv-grid' : 'orbit-tv-row'}>
      {games.map((game) => (
        <button
          key={game.id}
          type="button"
          data-tv-cover={game.id}
          aria-current={game.id === selectedId ? 'true' : undefined}
          aria-label={game.title}
          onFocus={() => onSelect(game.id)}
          onClick={(event) => {
            // The first click of a mouse only chooses; `detail` is 0 for a key.
            if (grid || event.detail !== 1) onPress(game);
          }}
        >
          <Cover game={game} fit="cover" />
          {named && <span>{game.title}</span>}
          {game.id === runningId && <small>Playing</small>}
        </button>
      ))}
    </div>
  );
}
