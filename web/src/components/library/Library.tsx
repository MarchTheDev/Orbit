import { useMemo, useState } from 'react';
import { CheckSquare, Plus, X } from 'lucide-react';
import type { Game, LibraryQuery, LibraryView } from '../../types';
import { statusLabel } from '../../data/status';
import { useLibraryDisplay } from '../../hooks/useLibraryDisplay';
import { useSelection } from '../../hooks/useSelection';
import { planBulkEdit, type BulkPatch, type GameChange } from '../../utils/bulkEdit';
import { EVERYTHING, genresOf } from '../../utils/libraryQuery';
import { announce } from '../../utils/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CoverShelf, type ShelfActions } from './CoverShelf';
import { DisplayPanel } from './DisplayPanel';
import { FilterPanel } from './FilterPanel';
import { GameList } from './GameList';
import { SelectionBar } from './SelectionBar';
import { ViewTabs } from './ViewTabs';

const plural = (count: number) => `${count} ${count === 1 ? 'game' : 'games'}`;

/** What has been narrowed, beyond the view that is open. */
function describeQuery(query: LibraryQuery, base: LibraryQuery): { key: keyof LibraryQuery; label: string }[] {
  const parts: { key: keyof LibraryQuery; label: string }[] = [];
  if (query.status && query.status !== base.status) parts.push({ key: 'status', label: statusLabel(query.status) });
  if (query.genre && query.genre !== base.genre) parts.push({ key: 'genre', label: query.genre });
  if (query.played !== null && query.played !== base.played) parts.push({ key: 'played', label: query.played ? 'Played' : 'Unplayed' });
  if (query.start !== 'any' && query.start !== base.start) {
    parts.push({ key: 'start', label: { steam: 'Starts through Steam', local: 'Starts from this PC', tracked: 'Timed by hand' }[query.start] });
  }
  return parts;
}

export function Library({
  games,
  allGames,
  text,
  onClearText,
  query,
  onQuery,
  views,
  savedViews,
  activeView,
  onOpenView,
  onSaveView,
  onUpdateView,
  onDeleteView,
  coverWidth,
  onCoverWidth,
  runningId,
  actions,
  onAdd,
  onImportSteam,
  onReorder,
  onChangeMany,
  onRemoveMany,
}: {
  /** The games the open view and the search leave, in order. */
  games: Game[];
  allGames: Game[];
  text: string;
  onClearText: () => void;
  query: LibraryQuery;
  onQuery: (patch: Partial<LibraryQuery>) => void;
  views: LibraryView[];
  savedViews: LibraryView[];
  activeView: LibraryView;
  onOpenView: (view: LibraryView) => void;
  onSaveView: (name: string) => void;
  onUpdateView: (id: string) => void;
  onDeleteView: (id: string) => void;
  coverWidth: number;
  onCoverWidth: (width: number) => void;
  runningId: string | null;
  actions: Omit<ShelfActions, 'onSelect'>;
  onAdd: () => void;
  onImportSteam: () => void;
  onReorder?: (fromId: string, toId: string, after: boolean) => void;
  onChangeMany: (changes: GameChange[]) => void;
  onRemoveMany: (ids: string[]) => void;
}) {
  const [display, setDisplay] = useLibraryDisplay();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const ids = useMemo(() => games.map((game) => game.id), [games]);
  const selection = useSelection(ids);
  const picked = games.filter((game) => selection.active && selection.has(game.id));
  const genres = useMemo(() => genresOf(allGames), [allGames]);
  const narrowed = describeQuery(query, activeView.query);
  const owned = allGames.some((game) => !game.planned);

  const shelfActions: ShelfActions = {
    ...actions,
    onSelect: (id, range) => (selection.active ? selection.toggle(id, range) : selection.start(id)),
  };

  const applyToPicked = (patch: BulkPatch, done: string) => {
    const { apply, undo } = planBulkEdit(picked, patch);
    if (apply.length === 0) {
      announce({ text: `Already ${done}` });
      return;
    }
    onChangeMany(apply);
    announce({
      text: `${plural(apply.length)} ${done}`,
      brief: true,
      actions: [{ label: 'Undo', onSelect: () => onChangeMany(undo) }],
    });
  };

  const shelf = {
    games,
    runningId,
    selecting: selection.active,
    isSelected: selection.has,
    actions: shelfActions,
    onReorder,
  };

  return (
    <div className="orbit-library">
      <header className="orbit-library-head">
        <ViewTabs
          views={views}
          saved={savedViews}
          activeId={activeView.id}
          query={query}
          count={games.length}
          onOpen={onOpenView}
          onUpdate={onUpdateView}
          onDelete={onDeleteView}
        />
        <div className="orbit-library-tools">
          <FilterPanel query={query} genres={genres} activeCount={narrowed.length} onChange={onQuery} onSave={onSaveView} />
          <DisplayPanel display={display} coverWidth={coverWidth} onChange={setDisplay} onCoverWidth={onCoverWidth} />
          <button
            type="button"
            className="orbit-btn-plain"
            aria-pressed={selection.active}
            onClick={() => (selection.active ? selection.stop() : selection.start())}
          >
            <CheckSquare className="size-4" strokeWidth={1.5} /> Select
          </button>
          <button type="button" className="orbit-btn-solid" onClick={onAdd}>
            <Plus className="size-4" strokeWidth={1.5} /> Add game
          </button>
        </div>
      </header>

      {(narrowed.length > 0 || text) && (
        <div className="orbit-narrowed">
          {text && (
            <button type="button" onClick={onClearText} aria-label={`Clear search for ${text}`}>
              Title has “{text}” <X className="size-3" />
            </button>
          )}
          {narrowed.map((part) => (
            <button key={part.key} type="button" onClick={() => onQuery({ [part.key]: activeView.query[part.key] })} aria-label={`Clear ${part.label}`}>
              {part.label} <X className="size-3" />
            </button>
          ))}
        </div>
      )}

      {games.length > 0 ? (
        display.layout === 'list'
          ? <GameList {...shelf} />
          : <CoverShelf {...shelf} display={display} width={coverWidth} />
      ) : !owned ? (
        <Empty title="Your shelf is empty" body="Add a game by its program, or bring in the ones Steam has installed.">
          <button type="button" className="orbit-btn-solid" onClick={onAdd}>Add game</button>
          <button type="button" className="orbit-btn-plain" onClick={onImportSteam}>Import from Steam</button>
        </Empty>
      ) : (
        <Empty
          title={text ? `No title has “${text}”` : `Nothing in ${activeView.name}`}
          body={narrowed.length > 0 ? 'The filters above may be hiding it.' : EMPTY_VIEW[activeView.id] ?? 'No game matches this view right now.'}
        >
          {(text || narrowed.length > 0) && (
            <button
              type="button"
              className="orbit-btn-plain"
              onClick={() => {
                onClearText();
                onQuery(activeView.query ?? EVERYTHING);
              }}
            >
              Clear filters
            </button>
          )}
        </Empty>
      )}

      {selection.active && (
        <SelectionBar
          count={picked.length}
          total={games.length}
          allFavorite={picked.length > 0 && picked.every((game) => game.favorite)}
          allHidden={picked.length > 0 && picked.every((game) => game.hidden)}
          onApply={applyToPicked}
          onRemove={() => setConfirmRemove(true)}
          onSelectAll={selection.all}
          onDone={selection.stop}
        />
      )}

      {confirmRemove && picked.length > 0 && (
        <ConfirmDialog
          title={`Remove ${plural(picked.length)}?`}
          description="This removes them from Orbit with their notes and session history, and it cannot be undone. The installed games and their files on disk are not touched."
          confirmLabel="Remove from Orbit"
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => {
            setConfirmRemove(false);
            onRemoveMany(picked.map((game) => game.id));
            announce({ text: `${plural(picked.length)} removed` });
            selection.stop();
          }}
        />
      )}
    </div>
  );
}

const EMPTY_VIEW: Record<string, string> = {
  playing: 'A game moves here the first time you play it.',
  favorites: 'Star a game and it is kept here.',
  hidden: 'Games you hide are kept here, with their time and notes.',
};

function Empty({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="orbit-nogames">
      <h2>{title}</h2>
      <p>{body}</p>
      <div>{children}</div>
    </div>
  );
}
