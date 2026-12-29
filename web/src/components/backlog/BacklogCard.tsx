import { Ellipsis, Heart } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import type { Game } from '../../types';
import { cn } from '../../utils/cn';
import { Cover } from '../ui/Cover';

/** Opens the game's own menu under the button, the one a right click opens. */
function openMenu(event: MouseEvent<HTMLElement>) {
  event.stopPropagation();
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  event.currentTarget.dispatchEvent(
    new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left, clientY: bottom + 4 }),
  );
}

/** One game on the board: a small cover, its name and one line about it. */
export function BacklogCard({
  game,
  line,
  times,
  held,
  onOpen,
  ...drag
}: {
  game: Game;
  line: ReactNode;
  /** Every HowLongToBeat time, for comparing. */
  times?: boolean;
  held?: boolean;
  onOpen: () => void;
}) {
  const { main = 0, mainExtra = 0, completionist = 0 } = game.hltb ?? {};
  return (
    <li className={cn('orbit-boardcard', held && 'is-held')} data-orbit-game={game.id} {...drag}>
      <button type="button" className="orbit-boardcard-open" onClick={onOpen} aria-label={game.title}>
        <Cover game={game} className="orbit-boardcard-cover" />
        <span>
          <strong>{game.title}</strong>
          <small>{line}</small>
          {times && (
            <small className="orbit-boardcard-times">
              {([['Story', main], ['Extras', mainExtra], ['Everything', completionist]] as const).map(([label, hours]) => (
                <span key={label}>{label} <b>{hours > 0 ? `${hours}h` : '?'}</b></span>
              ))}
            </small>
          )}
        </span>
        {game.favorite && <Heart className="size-3.5" fill="currentColor" aria-label="Favorite" />}
      </button>
      <button type="button" className="orbit-iconbtn" aria-haspopup="menu" aria-label={`More for ${game.title}`} onClick={openMenu}>
        <Ellipsis className="size-4" strokeWidth={1.5} />
      </button>
    </li>
  );
}
