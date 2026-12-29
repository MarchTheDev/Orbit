import { useMemo, useState } from 'react';
import { MoreHorizontal, Trash2 } from 'lucide-react';
import { PROTON_TIERS } from '../../data/protonTiers';
import type { Game, LibraryQuery, LibraryView, ProtonTier } from '../../types';
import { STATUS_OPTIONS } from '../../data/status';
import { LENGTH_LABELS, RATED_LABELS, START_LABELS, facetCounts, queryLibrary, sameQuery } from '../../utils/libraryQuery';
import { desktopOs } from '../../utils/platform';
import { Popover } from '../ui/Popover';

const GENRES_SHOWN = 8;
const entries = <T extends string>(labels: Record<T, string>) => (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));
const STARTS = entries(START_LABELS);
const LENGTHS = entries(LENGTH_LABELS);
const RATED = entries(RATED_LABELS);
const PROTON = (Object.keys(PROTON_TIERS) as ProtonTier[]).map((value) => ({ value, label: PROTON_TIERS[value].label }));
const PLAYED = [{ value: 'yes', label: 'Played' }, { value: 'no', label: 'Not played' }] as const;

/** Views and filters, always open, each with the games it would show. */
export function Facets({
  games,
  text,
  query,
  views,
  saved,
  activeView,
  onQuery,
  onOpenView,
  onUpdateView,
  onDeleteView,
}: {
  games: Game[];
  text: string;
  query: LibraryQuery;
  views: LibraryView[];
  /** The ones the player made, which are the ones that can be changed. */
  saved: LibraryView[];
  activeView: LibraryView;
  onQuery: (patch: Partial<LibraryQuery>) => void;
  onOpenView: (view: LibraryView) => void;
  onUpdateView: (id: string) => void;
  onDeleteView: (id: string) => void;
}) {
  const [allGenres, setAllGenres] = useState(false);
  const counts = useMemo(() => facetCounts(games, query, text), [games, query, text]);
  const viewCounts = useMemo(() => new Map(views.map((view) => [view.id, queryLibrary(games, view.query).length])), [games, views]);
  const genres = useMemo(
    () => [...counts.genre].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => ({ value: name, label: name })),
    [counts],
  );
  const own = saved.find((view) => view.id === activeView.id);
  const chosenGenre = genres.findIndex((genre) => genre.value === query.genre);

  return (
    <>
      <FacetHeading>Views</FacetHeading>
      {views.map((view) => (
        <div key={view.id} className="orbit-facet-view">
          <FacetRow label={view.name} count={viewCounts.get(view.id) ?? 0} pressed={view.id === activeView.id} onPress={() => onOpenView(view)} />
          {view.id === own?.id && (
            <Popover label={`Options for ${view.name}`} role="menu" align="start" buttonClassName="orbit-iconbtn" button={<MoreHorizontal className="size-4" />}>
              {(close) => (
                <button
                  type="button"
                  role="menuitem"
                  className="orbit-menu-row is-danger"
                  onClick={() => {
                    close();
                    onDeleteView(view.id);
                  }}
                >
                  <Trash2 className="size-4" strokeWidth={1.5} /> Delete this view
                </button>
              )}
            </Popover>
          )}
        </div>
      ))}
      {own && !sameQuery(own.query, query) && (
        <button type="button" className="orbit-facet-update" onClick={() => onUpdateView(own.id)}>Keep changes to {own.name}</button>
      )}
      <FacetGroup title="Status" options={STATUS_OPTIONS} counts={counts.status} value={query.status} onChange={(status) => onQuery({ status })} />
      <FacetGroup title="Starts from" options={STARTS} counts={counts.start} value={query.start === 'any' ? null : query.start} onChange={(start) => onQuery({ start: start ?? 'any' })} />
      <FacetGroup
        title="Genre"
        options={allGenres || chosenGenre >= GENRES_SHOWN ? genres : genres.slice(0, GENRES_SHOWN)}
        counts={counts.genre}
        value={query.genre}
        onChange={(genre) => onQuery({ genre })}
      />
      {genres.length > GENRES_SHOWN && chosenGenre < GENRES_SHOWN && (
        <button type="button" className="orbit-facet-update" onClick={() => setAllGenres((current) => !current)}>
          {allGenres ? 'Show fewer' : `Show all ${genres.length}`}
        </button>
      )}
      <FacetGroup title="Story length" options={LENGTHS} counts={counts.length} value={query.length === 'any' ? null : query.length} onChange={(length) => onQuery({ length: length ?? 'any' })} />
      <FacetGroup title="Your rating" options={RATED} counts={counts.rated} value={query.rated === 'any' ? null : query.rated} onChange={(rated) => onQuery({ rated: rated ?? 'any' })} />
      {desktopOs() === 'linux' && (
        <FacetGroup title="On Linux" options={PROTON} counts={counts.proton} value={query.proton === 'any' ? null : query.proton} onChange={(proton) => onQuery({ proton: proton ?? 'any' })} />
      )}
      <FacetGroup
        title="Played"
        options={PLAYED}
        counts={counts.played}
        value={query.played === null ? null : query.played ? 'yes' : 'no'}
        onChange={(played) => onQuery({ played: played === null ? null : played === 'yes' })}
      />
    </>
  );
}

function FacetHeading({ children }: { children: string }) {
  return <h2 className="orbit-facet-title">{children}</h2>;
}

function FacetRow({ label, count, pressed, onPress }: { label: string; count: number; pressed: boolean; onPress: () => void }) {
  return (
    <button type="button" className="orbit-facet" aria-pressed={pressed} data-empty={count === 0 || undefined} onClick={onPress}>
      <span className="truncate">{label}</span>
      <small>{count}</small>
    </button>
  );
}

/** One question with its answers. Pressing the chosen one again takes it off. */
function FacetGroup<T extends string>({
  title,
  options,
  counts,
  value,
  onChange,
}: {
  title: string;
  options: readonly { value: T; label: string }[];
  counts: Map<string, number>;
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  const shown = options.filter((option) => counts.has(option.value) || option.value === value);
  if (shown.length === 0) return null;
  return (
    <div role="group" aria-label={title}>
      <FacetHeading>{title}</FacetHeading>
      {shown.map((option) => (
        <FacetRow
          key={option.value}
          label={option.label}
          count={counts.get(option.value) ?? 0}
          pressed={option.value === value}
          onPress={() => onChange(option.value === value ? null : option.value)}
        />
      ))}
    </div>
  );
}
