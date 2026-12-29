import { memo } from 'react';
import { Check, Play, Square, Heart } from 'lucide-react';
import type { Game } from '../../types';
import { statusLabel } from '../../data/status';
import { fmtBytes, fmtDate, fmtMinutes } from '../../utils/format';
import { storyProgress } from '../../utils/libraryQuery';
import { cn } from '../../utils/cn';
import { Cover } from '../ui/Cover';
import { Near } from '../ui/Near';
import { Stars } from '../ui/Stars';
import { OrbitRing } from '../ui/OrbitRing';
import { useDragReorder } from '../../hooks/useDragReorder';
import { FIRST_SCREEN, pressGame, type ShelfActions } from './CoverShelf';

/** The library as rows, for reading numbers rather than looking at covers. */
export function GameList({
  games,
  runningId,
  selecting,
  isSelected,
  actions,
  onReorder,
  from = 0,
}: {
  games: Game[];
  from?: number;
  runningId: string | null;
  selecting: boolean;
  isSelected: (id: string) => boolean;
  actions: ShelfActions;
  onReorder?: (fromId: string, toId: string, after: boolean) => void;
}) {
  const { bind, dragging } = useDragReorder(selecting ? undefined : onReorder);
  return (
    <div className="orbit-list">
      <div className="orbit-list-head" aria-hidden>
        <span />
        <span>Game</span>
        <span>Status</span>
        <span>Your rating</span>
        <span>Last played</span>
        <span>Playtime</span>
        <span>Size</span>
        <span />
      </div>
      {games.map((game, index) => {
        const selected = selecting && isSelected(game.id);
        return (
          <Near
            key={game.id}
            first={from + index < FIRST_SCREEN}
            role="button"
            tabIndex={0}
            data-orbit-pad="tile"
            data-orbit-game={game.id}
            data-dragging={dragging === game.id || undefined}
            aria-label={game.title}
            aria-pressed={selecting ? selected : undefined}
            className="orbit-list-row"
            {...bind(game.id)}
            onClick={(event) => pressGame(event, game.id, selecting, actions)}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key !== 'Enter' && !(selecting && event.key === ' ')) return;
              event.preventDefault();
              if (selecting) actions.onSelect(game.id, event.shiftKey);
              else actions.onOpen(game.id);
            }}
          >
            <Cells game={game} running={game.id === runningId} selecting={selecting} selected={selected} actions={actions} />
          </Near>
        );
      })}
    </div>
  );
}

/** Everything in a row, left alone while other rows change. */
const Cells = memo(function Cells({
  game,
  running,
  selecting,
  selected,
  actions,
}: {
  game: Game;
  running: boolean;
  selecting: boolean;
  selected: boolean;
  actions: ShelfActions;
}) {
  const progress = storyProgress(game);
  return (
    <>
      {selecting
        ? <span className="orbit-tile-check is-inline" aria-hidden>{selected && <Check className="size-4" strokeWidth={2.5} />}</span>
        : <Cover game={game} className="orbit-list-cover" fit="cover" />}
      <span className="orbit-list-title">{game.title}</span>
      <span>{running ? <span className="orbit-tile-live">Playing now</span> : statusLabel(game.status)}</span>
      <span>{game.myRating ? <Stars rating={game.myRating} /> : ''}</span>
      <span>{game.lastPlayed ? fmtDate(game.lastPlayed) : 'Never'}</span>
      <span className="orbit-list-number">
        {progress !== null && progress > 0 && <OrbitRing progress={progress} size={12} />}
        {fmtMinutes(game.playSecs / 60)}
      </span>
      <span className="orbit-list-number">{game.sizeBytes > 0 ? fmtBytes(game.sizeBytes) : ''}</span>
      <span className="orbit-list-actions" data-orbit-pad-skip="">
        <button
          type="button"
          className={cn('orbit-iconbtn', game.favorite && 'is-favorite')}
          aria-label={game.favorite ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`}
          aria-pressed={game.favorite}
          onClick={(event) => {
            event.stopPropagation();
            actions.onToggleFavorite(game.id);
          }}
        >
          <Heart className="size-4" strokeWidth={1.5} fill={game.favorite ? 'currentColor' : 'none'} />
        </button>
        <button
          type="button"
          className="orbit-iconbtn"
          aria-label={running ? `Stop ${game.title}` : `Play ${game.title}`}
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
      </span>
    </>
  );
});
