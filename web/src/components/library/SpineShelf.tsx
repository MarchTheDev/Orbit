import type { CSSProperties } from 'react';
import type { Game } from '../../types';
import { cn } from '../../utils/cn';
import { pressGame, type ShelfProps } from './CoverShelf';

/** A longer story makes a thicker box. */
function thickness(game: Game): number {
  const hours = game.hltb?.main ?? 12;
  return Math.round(Math.max(30, Math.min(76, 24 + hours * 0.8)));
}

/** The library side on, the way boxes stand on a shelf. */
export function SpineShelf({ games, runningId, selecting, isSelected, actions }: ShelfProps) {
  return (
    <div className="orbit-spines">
      {games.map((game) => (
        <button
          key={game.id}
          type="button"
          className={cn('orbit-spine', game.id === runningId && 'is-running')}
          data-orbit-pad="tile"
          data-orbit-game={game.id}
          aria-label={game.title}
          title={game.title}
          aria-pressed={selecting ? isSelected(game.id) : undefined}
          style={{ '--hue': game.hue, width: thickness(game) } as CSSProperties}
          onClick={(event) => pressGame(event, game.id, selecting, actions)}
        >
          <span>{game.title}</span>
        </button>
      ))}
    </div>
  );
}
