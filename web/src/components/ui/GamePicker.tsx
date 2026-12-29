import { useState } from 'react';
import type { Game } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { Cover } from './Cover';
import { Modal } from './Modal';
import { SearchField } from './SearchField';

/** Choosing library games for a page that keeps its own list. Stays open for more than one. */
export function GamePicker({
  title,
  subtitle,
  action = 'Add',
  games,
  onPick,
  onClose,
}: {
  title: string;
  subtitle: string;
  /** The word at the end of each row. */
  action?: string;
  games: Game[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const shown = games.filter((game) => game.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Modal title={title} subtitle={subtitle} size="lg" onClose={onClose}>
      {games.length === 0 ? (
        <p className="text-sm text-muted">Every library game is already here.</p>
      ) : (
        <div className="space-y-3">
          <SearchField value={query} onChange={setQuery} placeholder="Search your library" inputWrapperClassName="w-full" inputClassName="!w-full" />
          <ul className="orbit-picklist">
            {shown.map((game) => (
              <li key={game.id}>
                <button type="button" onClick={() => onPick(game.id)}>
                  <Cover game={game} className="orbit-picklist-cover" />
                  <strong>{game.title}</strong>
                  <small>{game.playSecs > 0 ? `${fmtMinutes(game.playSecs / 60)} played` : 'Not played yet'}</small>
                  <span>{action}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
