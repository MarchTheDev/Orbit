import { EyeOff, Eye, Star, StarOff, Trash2, X } from 'lucide-react';
import type { GameStatus } from '../../types';
import type { BulkPatch } from '../../utils/bulkEdit';
import { STATUS_OPTIONS } from '../../data/status';
import { Popover } from '../ui/Popover';

/** What can be done to every selected game at once. */
export function SelectionBar({
  count,
  total,
  allFavorite,
  allHidden,
  onApply,
  onRemove,
  onSelectAll,
  onDone,
}: {
  count: number;
  total: number;
  allFavorite: boolean;
  allHidden: boolean;
  onApply: (patch: BulkPatch, done: string) => void;
  onRemove: () => void;
  onSelectAll: () => void;
  onDone: () => void;
}) {
  const none = count === 0;
  const setStatus = (status: GameStatus, label: string) => onApply({ status }, `marked ${label}`);
  return (
    <div className="orbit-selectbar" role="toolbar" aria-label="Selected games">
      <span className="orbit-selectbar-count">{none ? 'Select games' : `${count} selected`}</span>
      {count < total && <button type="button" className="orbit-btn-plain" onClick={onSelectAll}>Select all {total}</button>}
      <fieldset disabled={none}>
        <Popover label="Set status" role="menu" align="start" className="is-above" button="Set status">
          {(close) => STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitem"
              className="orbit-menu-row"
              onClick={() => {
                close();
                setStatus(option.value, option.label);
              }}
            >
              {option.label}
            </button>
          ))}
        </Popover>
        <button
          type="button"
          className="orbit-btn-plain"
          onClick={() => onApply({ favorite: !allFavorite }, allFavorite ? 'removed from favorites' : 'added to favorites')}
        >
          {allFavorite ? <StarOff className="size-4" strokeWidth={1.5} /> : <Star className="size-4" strokeWidth={1.5} />}
          {allFavorite ? 'Unfavorite' : 'Favorite'}
        </button>
        <button type="button" className="orbit-btn-plain" onClick={() => onApply({ hidden: !allHidden }, allHidden ? 'shown again' : 'hidden')}>
          {allHidden ? <Eye className="size-4" strokeWidth={1.5} /> : <EyeOff className="size-4" strokeWidth={1.5} />}
          {allHidden ? 'Show' : 'Hide'}
        </button>
        <button type="button" className="orbit-btn-plain is-danger" onClick={onRemove}>
          <Trash2 className="size-4" strokeWidth={1.5} /> Remove
        </button>
      </fieldset>
      <button type="button" className="orbit-iconbtn" onClick={onDone} aria-label="Stop selecting" title="Stop selecting (Esc)">
        <X className="size-4" />
      </button>
    </div>
  );
}
