import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { GameStatus, LibraryQuery, SortKey } from '../../types';
import { SORT_OPTIONS } from '../../utils/libraryQuery';
import { STATUS_OPTIONS } from '../../data/status';
import { Popover, Segmented } from '../ui/Popover';
import { Select } from '../ui/Select';

const PLAYED = [
  { value: 'any', label: 'Any' },
  { value: 'yes', label: 'Played' },
  { value: 'no', label: 'Unplayed' },
] as const;

const STARTS: { value: LibraryQuery['start']; label: string }[] = [
  { value: 'any', label: 'Any way' },
  { value: 'steam', label: 'Through Steam' },
  { value: 'local', label: 'From a program on this PC' },
  { value: 'tracked', label: 'Timed by hand' },
];

/** Which games are shown and in what order, and a way to keep the answer. */
export function FilterPanel({
  query,
  genres,
  activeCount,
  onChange,
  onSave,
}: {
  query: LibraryQuery;
  genres: { name: string; count: number }[];
  activeCount: number;
  onChange: (patch: Partial<LibraryQuery>) => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <Popover
      label="Filter and sort"
      className="w-80"
      button={
        <>
          <SlidersHorizontal className="size-4" strokeWidth={1.5} />
          Filter
          {activeCount > 0 && <span className="orbit-count">{activeCount}</span>}
        </>
      }
    >
      {(close) => (
        <>
          <div className="orbit-field">
            <span>Sort by</span>
            <Select<SortKey> value={query.sort} onChange={(sort) => onChange({ sort })} options={SORT_OPTIONS} ariaLabel="Sort by" />
          </div>
          <div className="orbit-field">
            <span>Status</span>
            <Select<GameStatus | ''>
              value={query.status ?? ''}
              onChange={(status) => onChange({ status: status || null })}
              options={[{ value: '', label: 'Any status' }, ...STATUS_OPTIONS]}
              ariaLabel="Status"
            />
          </div>
          <div className="orbit-field">
            <span>Genre</span>
            <Select
              value={query.genre ?? ''}
              onChange={(genre) => onChange({ genre: genre || null })}
              options={[{ value: '', label: 'Any genre' }, ...genres.map((genre) => ({ value: genre.name, label: `${genre.name} (${genre.count})` }))]}
              ariaLabel="Genre"
            />
          </div>
          <div className="orbit-field">
            <span>Starts</span>
            <Select value={query.start} onChange={(start) => onChange({ start })} options={STARTS} ariaLabel="How the game starts" />
          </div>
          <Segmented
            label="Played"
            value={query.played === null ? 'any' : query.played ? 'yes' : 'no'}
            options={PLAYED}
            onChange={(value) => onChange({ played: value === 'any' ? null : value === 'yes' })}
          />
          <form
            className="orbit-saveview"
            onSubmit={(event) => {
              event.preventDefault();
              const wanted = name.trim();
              if (!wanted) return;
              onSave(wanted);
              setName('');
              close();
            }}
          >
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={32} placeholder="Name this view" aria-label="Name for a new view" />
            <button type="submit" className="orbit-btn-plain" disabled={!name.trim()}>Save view</button>
          </form>
        </>
      )}
    </Popover>
  );
}
