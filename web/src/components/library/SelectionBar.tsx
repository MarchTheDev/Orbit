import { EyeOff, Eye, Heart, HeartOff, PackageOpen, Star, Trash2, X } from 'lucide-react';
import type { GameStatus } from '../../types';
import type { BulkPatch } from '../../utils/bulkEdit';
import { STATUS_OPTIONS } from '../../data/status';
import { ratingText } from '../../utils/rating';
import { Popover } from '../ui/Popover';
import { Stars } from '../ui/Stars';

/** What can be done to every selected game at once. */
export function SelectionBar({
  count,
  total,
  allFavorite,
  allHidden,
  onApply,
  onCompress,
  onRemove,
  onSelectAll,
  onDone,
}: {
  count: number;
  total: number;
  allFavorite: boolean;
  allHidden: boolean;
  onApply: (patch: BulkPatch, done: string) => void;
  /** Only where games can be compressed. */
  onCompress?: () => void;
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
        <Popover label="Rate" role="menu" align="start" className="is-above" button={<><Star className="size-4" strokeWidth={1.5} /> Rate</>}>
          {(close) => [10, 8, 6, 4, 2, 0].map((myRating) => (
            <button
              key={myRating}
              type="button"
              role="menuitem"
              className="orbit-menu-row"
              onClick={() => {
                close();
                onApply({ myRating }, myRating ? `rated ${ratingText(myRating)}` : 'no longer rated');
              }}
            >
              {myRating ? <Stars rating={myRating} /> : 'No rating'}
            </button>
          ))}
        </Popover>
        <button
          type="button"
          className="orbit-btn-plain"
          onClick={() => onApply({ favorite: !allFavorite }, allFavorite ? 'removed from favorites' : 'added to favorites')}
        >
          {allFavorite ? <HeartOff className="size-4" strokeWidth={1.5} /> : <Heart className="size-4" strokeWidth={1.5} />}
          {allFavorite ? 'Unfavorite' : 'Favorite'}
        </button>
        <button type="button" className="orbit-btn-plain" onClick={() => onApply({ hidden: !allHidden }, allHidden ? 'shown again' : 'hidden')}>
          {allHidden ? <Eye className="size-4" strokeWidth={1.5} /> : <EyeOff className="size-4" strokeWidth={1.5} />}
          {allHidden ? 'Show' : 'Hide'}
        </button>
        {onCompress && <button type="button" className="orbit-btn-plain" onClick={onCompress}><PackageOpen className="size-4" strokeWidth={1.5} /> Compress</button>}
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
