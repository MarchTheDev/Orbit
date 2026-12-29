import { memo, type MouseEvent } from 'react';
import { Check, Pencil, Play, Square, Heart } from 'lucide-react';
import type { Game } from '../../types';
import type { LibraryDisplay } from '../../hooks/useLibraryDisplay';
import { useDragReorder } from '../../hooks/useDragReorder';
import { fmtMinutes } from '../../utils/format';
import { storyProgress } from '../../utils/libraryQuery';
import { cn } from '../../utils/cn';
import { Cover } from '../ui/Cover';
import { Near } from '../ui/Near';
import { OrbitRing } from '../ui/OrbitRing';

/** How many games are drawn before anything is measured. */
export const FIRST_SCREEN = 40;
const CORNER_PX = { square: 0, soft: 6, round: 18 } as const;

export interface ShelfActions {
  onOpen: (id: string) => void;
  onPlay: (game: Game) => void;
  onStop: () => void;
  onEdit: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  /** A press while selecting, or one with Ctrl or Shift held. */
  onSelect: (id: string, range: boolean) => void;
}

export interface ShelfProps {
  games: Game[];
  /** How many games are drawn above these, in the groups before. */
  from?: number;
  runningId: string | null;
  selecting: boolean;
  isSelected: (id: string) => boolean;
  actions: ShelfActions;
}

/** What a press on a game means: open it, unless games are being picked. */
export function pressGame(event: MouseEvent, id: string, selecting: boolean, actions: ShelfActions) {
  if (selecting || event.ctrlKey || event.metaKey || event.shiftKey) actions.onSelect(id, event.shiftKey);
  else actions.onOpen(id);
}

export function CoverShelf({
  games,
  from = 0,
  runningId,
  selecting,
  isSelected,
  actions,
  display,
  width,
  onReorder,
}: ShelfProps & {
  display: LibraryDisplay;
  width: number;
  /** Set while the library is in the player's own order. */
  onReorder?: (fromId: string, toId: string, after: boolean) => void;
}) {
  const { bind, dragging } = useDragReorder(selecting ? undefined : onReorder, { grid: true });
  return (
    <div
      className="orbit-shelf"
      style={{
        gridTemplateColumns: `repeat(auto-fill, minmax(${width}px, 1fr))`,
        '--orbit-cover-radius': `${CORNER_PX[display.corners]}px`,
      } as React.CSSProperties}
    >
      {games.map((game, index) => (
        <Near key={game.id} first={from + index < FIRST_SCREEN} className="orbit-tile" data-dragging={dragging === game.id || undefined} data-orbit-game={game.id} {...bind(game.id)}>
          <Tile
            game={game}
            running={game.id === runningId}
            selecting={selecting}
            selected={selecting && isSelected(game.id)}
            display={display}
            actions={actions}
          />
        </Near>
      ))}
    </div>
  );
}

const Tile = memo(function Tile({
  game,
  running,
  selecting,
  selected,
  display,
  actions,
}: {
  game: Game;
  running: boolean;
  selecting: boolean;
  selected: boolean;
  display: LibraryDisplay;
  actions: ShelfActions;
}) {
  const progress = storyProgress(game);
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        data-orbit-pad="tile"
        aria-label={game.title}
        aria-pressed={selecting ? selected : undefined}
        className="orbit-tile-cover"
        style={{ aspectRatio: display.shape.replace(':', ' / ') }}
        onClick={(event) => pressGame(event, game.id, selecting, actions)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== 'Enter' && !(selecting && event.key === ' ')) return;
          event.preventDefault();
          if (selecting) actions.onSelect(game.id, event.shiftKey);
          else actions.onOpen(game.id);
        }}
      >
        <Cover game={game} className="size-full" fit={display.fit === 'auto' ? undefined : display.fit} />
        {selecting ? (
          <span className="orbit-tile-check" aria-hidden>{selected && <Check className="size-4" strokeWidth={2.5} />}</span>
        ) : (
          <div className="orbit-tile-actions" data-orbit-pad-skip="">
            <button
              type="button"
              className={cn('orbit-tile-btn is-star', game.favorite && 'is-on')}
              aria-label={game.favorite ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`}
              aria-pressed={game.favorite}
              title={game.favorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={(event) => {
                event.stopPropagation();
                actions.onToggleFavorite(game.id);
              }}
            >
              <Heart className="size-4" strokeWidth={1.5} fill={game.favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              className="orbit-tile-btn is-edit"
              aria-label={`Edit ${game.title}`}
              title="Edit game"
              onClick={(event) => {
                event.stopPropagation();
                actions.onEdit(game.id);
              }}
            >
              <Pencil className="size-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className={cn('orbit-tile-btn is-play', running && 'is-on')}
              aria-label={running ? `Stop ${game.title}` : `Play ${game.title}`}
              title={running ? 'Stop' : 'Play'}
              onClick={(event) => {
                event.stopPropagation();
                if (running) actions.onStop();
                else actions.onPlay(game);
              }}
            >
              {running
                ? <Square className="size-3.5" fill="currentColor" strokeWidth={0} />
                : <Play className="size-4" fill="currentColor" strokeWidth={0} />}
            </button>
          </div>
        )}
      </div>
      {display.label !== 'nothing' && <p className="orbit-tile-title">{game.title}</p>}
      {display.label === 'title-info' && (
        <p className="orbit-tile-info">
          {progress !== null && progress > 0 && <OrbitRing progress={progress} size={12} />}
          {running ? <span className="orbit-tile-live">Playing now</span> : game.playSecs > 0 ? fmtMinutes(game.playSecs / 60) : 'Not played'}
        </p>
      )}
    </>
  );
});
