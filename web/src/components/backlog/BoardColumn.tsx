import { useState, type ReactNode } from 'react';
import type { Game } from '../../types';
import { cn } from '../../utils/cn';

/** Cards drawn before the rest are asked for: years of finished games add up. */
const FIRST = 40;

/** One stage of the board, with a line showing where a held card would land. */
export function BoardColumn({
  id,
  title,
  figure,
  empty,
  games,
  landing,
  children,
}: {
  id: string;
  title: string;
  /** What the column adds up to. */
  figure: string;
  empty: string;
  games: Game[];
  /** The card a held one would go in front of, null for the end, undefined for none. */
  landing: string | null | undefined;
  children: (game: Game) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? games : games.slice(0, FIRST);
  const line = <li className="orbit-board-landing" aria-hidden />;
  return (
    <section className={cn('orbit-boardcolumn', landing !== undefined && 'is-over')} data-board-column={id} aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span>{figure}</span>
      </header>
      <ul>
        {shown.flatMap((game) => (landing === game.id ? [<li key="landing" className="orbit-board-landing" aria-hidden />, children(game)] : [children(game)]))}
        {landing === null && line}
      </ul>
      {games.length === 0 && <p>{empty}</p>}
      {shown.length < games.length && (
        <button type="button" className="orbit-btn-plain" onClick={() => setAll(true)}>Show all {games.length}</button>
      )}
    </section>
  );
}
