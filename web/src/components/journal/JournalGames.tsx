import { BookOpen, Plus } from 'lucide-react';
import { useRef, useState, type MouseEvent } from 'react';
import { useDragReorder } from '../../hooks/useDragReorder';
import type { JournalCount } from '../../hooks/useJournal';
import type { Game } from '../../types';
import { cn } from '../../utils/cn';
import { moveInOrder } from '../../utils/reorder';
import { Cover } from '../ui/Cover';
import { SearchField } from '../ui/SearchField';

/** Everything, or one game. Drag a game to keep the ones being written about on top. */
export function JournalGames({
  games,
  counts,
  entries,
  selected,
  onSelect,
  onMenu,
  onOrder,
  onAdd,
}: {
  /** In the order they are shown. */
  games: Game[];
  counts: Map<string, JournalCount>;
  /** Entries over every game. */
  entries: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMenu: (event: MouseEvent, id: string) => void;
  onOrder?: (ids: string[]) => void;
  onAdd: () => void;
}) {
  const [query, setQuery] = useState('');
  const shown = games.filter((game) => game.title.toLowerCase().includes(query.trim().toLowerCase()));
  const list = useRef<HTMLUListElement>(null);
  const { bind, dragging } = useDragReorder(
    onOrder && ((from, to, after) => onOrder(moveInOrder(games.map((game) => game.id), from, to, after))),
    // The whole row is a button, so the press has to be allowed to start there.
    { container: list, fromButtons: true },
  );
  return (
    <aside className="orbit-journalgames">
      <SearchField value={query} onChange={setQuery} placeholder="Find a game" inputWrapperClassName="w-full" inputClassName="!w-full" />
      <button type="button" className="orbit-journalgame" aria-pressed={selected === null} onClick={() => onSelect(null)}>
        <span className="orbit-journalgame-all"><BookOpen className="size-4" strokeWidth={1.5} /></span>
        <strong>Everything</strong>
        <small>{entries}</small>
      </button>
      <ul ref={list}>
        {shown.map((game) => (
          <li key={game.id}>
            <button
              type="button"
              className={cn('orbit-journalgame', dragging === game.id && 'opacity-90')}
              data-orbit-journal-game={game.id}
              aria-pressed={selected === game.id}
              onClick={() => onSelect(game.id)}
              onContextMenu={(event) => onMenu(event, game.id)}
              {...bind(game.id)}
            >
              <Cover game={game} className="orbit-journalgame-cover" />
              <strong>{game.title}</strong>
              <small>{counts.get(game.id)?.count ?? 0}</small>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="orbit-btn-plain" onClick={onAdd}>
        <Plus className="size-4" strokeWidth={1.5} />
        Add games
      </button>
    </aside>
  );
}
