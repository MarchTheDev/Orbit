import { useMemo, useState } from 'react';
import { CheckSquare, Filter, Plus, X } from 'lucide-react';
import type { Game, LibraryQuery, LibraryView } from '../../types';
import { useLibraryDisplay } from '../../hooks/useLibraryDisplay';
import { useSteady } from '../../hooks/useSteady';
import { useSelection } from '../../hooks/useSelection';
import { canCompress, compress, stopCompression } from '../../services/compression';
import { planBulkEdit, type BulkPatch, type GameChange } from '../../utils/bulkEdit';
import { EVERYTHING, SORT_OPTIONS, groupLibrary, sameQuery, type LibraryGroup } from '../../utils/libraryQuery';
import { announce } from '../../utils/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PageHead } from '../ui/Page';
import { Popover } from '../ui/Popover';
import { SearchField } from '../ui/SearchField';
import { Select } from '../ui/Select';
import { CoverShelf, type ShelfActions } from './CoverShelf';
import { DisplayPanel } from './DisplayPanel';
import { Facets } from './Facets';
import { GameList } from './GameList';
import { SaveView } from './SaveView';
import { SelectionBar } from './SelectionBar';
import { SpineShelf } from './SpineShelf';

const plural = (count: number) => `${count} ${count === 1 ? 'game' : 'games'}`;

const LAYOUTS = [{ value: 'covers', label: 'Covers' }, { value: 'spines', label: 'Spines' }, { value: 'list', label: 'List' }] as const;
const GROUPS: { value: LibraryGroup; label: string }[] = [
  { value: 'none', label: 'Not grouped' },
  { value: 'status', label: 'By status' },
  { value: 'genre', label: 'By genre' },
  { value: 'start', label: 'By launcher' },
  { value: 'length', label: 'By length' },
  { value: 'rated', label: 'By your rating' },
];

/** The games, with every way of narrowing them open beside them. */
export function Library({
  games,
  allGames,
  text,
  onText,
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
  onText: (text: string) => void;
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
  const groups = useMemo(() => groupLibrary(games, display.group), [games, display.group]);
  const starts = useMemo(() => {
    let above = 0;
    return groups.map((group) => (above += group.games.length) - group.games.length);
  }, [groups]);
  const ids = useMemo(() => groups.flatMap((group) => group.games.map((game) => game.id)), [groups]);
  const selection = useSelection(ids);
  const picked = games.filter((game) => selection.active && selection.has(game.id));
  const narrowed = !sameQuery({ ...query, sort: 'title' }, { ...activeView.query, sort: 'title' });
  const owned = allGames.some((game) => !game.planned);

  const shelfActions = useSteady<ShelfActions>({
    ...actions,
    onSelect: (id, range) => (selection.active ? selection.toggle(id, range) : selection.start(id)),
  });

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

  const compressPicked = () => {
    const installed = picked.filter((game) => game.installDir);
    if (installed.length === 0) return announce({ text: 'None of these are installed here' });
    compress(installed);
    announce({ text: `Compressing ${plural(installed.length)}`, detail: 'Storage shows how far along it is.', actions: [{ label: 'Stop', onSelect: stopCompression }], brief: true });
  };

  const shelf = {
    runningId,
    selecting: selection.active,
    isSelected: selection.has,
    actions: shelfActions,
  };
  // Dragging arranges the whole library, which a grouped one is not showing.
  const reorder = display.group === 'none' ? onReorder : undefined;

  const facets = (
    <Facets
      games={allGames}
      text={text}
      query={query}
      views={views}
      saved={savedViews}
      activeView={activeView}
      onQuery={onQuery}
      onOpenView={onOpenView}
      onUpdateView={onUpdateView}
      onDeleteView={onDeleteView}
    />
  );

  return (
    <div className="orbit-page">
      <PageHead title={activeView.id === 'all' ? 'Library' : activeView.name} meta={plural(games.length)}>
        <button type="button" className="orbit-btn-plain" onClick={onImportSteam}>Import from Steam</button>
        <button type="button" className="orbit-btn-solid" onClick={onAdd}>
          <Plus className="size-4" strokeWidth={1.5} /> Add game
        </button>
      </PageHead>

      <div className="orbit-library">
        <aside className="orbit-facets" aria-label="Filters">{facets}</aside>
        <div className="min-w-0">
          <div className="orbit-library-tools">
            <SearchField value={text} onChange={onText} placeholder="Search the library" className="orbit-library-search" inputWrapperClassName="flex-1" inputClassName="!w-full" />
            <div className="orbit-segmented" role="group" aria-label="Layout">
              {LAYOUTS.map((layout) => (
                <button key={layout.value} type="button" aria-pressed={display.layout === layout.value} onClick={() => setDisplay({ layout: layout.value })}>{layout.label}</button>
              ))}
            </div>
            <Select value={query.sort} onChange={(sort) => onQuery({ sort })} options={SORT_OPTIONS} className="orbit-toolselect" menuClassName="w-48" ariaLabel="Sort by" />
            <Select value={display.group} onChange={(group) => setDisplay({ group })} options={GROUPS} className="orbit-toolselect" menuClassName="w-48" ariaLabel="Group" />
            {display.layout === 'covers' && <DisplayPanel display={display} coverWidth={coverWidth} onChange={setDisplay} onCoverWidth={onCoverWidth} />}
            <div className="orbit-library-filter">
              <Popover label="Filters" align="start" className="orbit-facets-panel" button={<><Filter className="size-4" strokeWidth={1.5} /> Filters</>}>{facets}</Popover>
            </div>
            <button
              type="button"
              className="orbit-btn-plain"
              aria-pressed={selection.active}
              onClick={() => (selection.active ? selection.stop() : selection.start())}
            >
              <CheckSquare className="size-4" strokeWidth={1.5} /> Select
            </button>
            {narrowed && (
              <>
                <SaveView onSave={onSaveView} />
                <button type="button" className="orbit-btn-plain" onClick={() => onQuery({ ...activeView.query, sort: query.sort })}>
                  <X className="size-4" strokeWidth={1.5} /> Clear filters
                </button>
              </>
            )}
          </div>

          {games.length > 0 ? (
            groups.map((group, at) => (
              <section key={group.name} className="orbit-librarygroup">
                {group.name && <h2 className="orbit-title-2">{group.name} <small>{group.games.length}</small></h2>}
                {display.layout === 'list' && <GameList {...shelf} from={starts[at]} games={group.games} onReorder={reorder} />}
                {display.layout === 'spines' && <SpineShelf {...shelf} games={group.games} />}
                {display.layout === 'covers' && <CoverShelf {...shelf} from={starts[at]} games={group.games} onReorder={reorder} display={display} width={coverWidth} />}
              </section>
            ))
          ) : !owned ? (
            <Empty title="Your shelf is empty" body="Add a game by its program, or bring in the ones Steam has installed.">
              <button type="button" className="orbit-btn-solid" onClick={onAdd}>Add game</button>
              <button type="button" className="orbit-btn-plain" onClick={onImportSteam}>Import from Steam</button>
            </Empty>
          ) : (
            <Empty
              title={text ? `No title has “${text}”` : `Nothing in ${activeView.name}`}
              body={narrowed ? 'The filters may be hiding it.' : EMPTY_VIEW[activeView.id] ?? 'No game matches this view right now.'}
            >
              {(text || narrowed) && (
                <button
                  type="button"
                  className="orbit-btn-plain"
                  onClick={() => {
                    onText('');
                    onQuery(activeView.query ?? EVERYTHING);
                  }}
                >
                  Clear filters
                </button>
              )}
            </Empty>
          )}
        </div>
      </div>

      {selection.active && (
        <SelectionBar
          count={picked.length}
          total={games.length}
          allFavorite={picked.length > 0 && picked.every((game) => game.favorite)}
          allHidden={picked.length > 0 && picked.every((game) => game.hidden)}
          onApply={applyToPicked}
          onCompress={canCompress() ? compressPicked : undefined}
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
  favorites: 'Press the heart on a game and it is kept here.',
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
