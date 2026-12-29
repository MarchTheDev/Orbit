import type { ReactNode } from 'react';
import type { Game } from '../../types';
import { Cover } from './Cover';

/** A cover to press, with its name and one line about it. */
export function GameTile({ game, line, onOpen }: { game: Game; line?: ReactNode; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="orbit-gametile" data-orbit-pad="tile" data-orbit-game={game.id} onClick={() => onOpen(game.id)}>
      <Cover game={game} className="orbit-gametile-cover" />
      <strong>{game.title}</strong>
      {line && <small>{line}</small>}
    </button>
  );
}
