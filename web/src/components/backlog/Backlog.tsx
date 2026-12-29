import { Plus, Shuffle, Heart, Timer } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useBoardDrag } from '../../hooks/useBoardDrag';
import { useListUpkeep } from '../../hooks/useListUpkeep';
import { usePlanning } from '../../hooks/usePlanning';
import type { Game, GameStatus } from '../../types';
import {
  BOARD_ORDERS,
  COLUMNS,
  hoursLeft,
  LENGTH_FILTERS,
  matchesBoard,
  pickOne,
  sortBoard,
  totalLeft,
  type BoardFilter,
  type BoardOrder,
} from '../../utils/backlogBoard';
import { fmtMinutes } from '../../utils/format';
import { inLibraryShelf, onBacklogPage } from '../../utils/library';
import { parseGameRelease, releaseCountdown } from '../../utils/releaseCalendar';
import { placeBefore } from '../../utils/reorder';
import { GamePicker } from '../ui/GamePicker';
import { HeadStat, PageHead } from '../ui/Page';
import { SearchField } from '../ui/SearchField';
import { Select } from '../ui/Select';
import { BacklogCard } from './BacklogCard';
import { BoardColumn } from './BoardColumn';
import { Suggestion } from './Suggestion';

const NO_FILTER: BoardFilter = { query: '', length: 'all', favorites: false };
const count = (games: Game[]) => `${games.length} ${games.length === 1 ? 'game' : 'games'}`;

/** What is worth saying about a card, by where it is. */
function lineFor(game: Game): string {
  const release = parseGameRelease(game);
  if (release.unreleased && game.playSecs === 0) return releaseCountdown(release);
  const played = game.playSecs > 0 ? `${fmtMinutes(game.playSecs / 60)} played` : null;
  if (game.status === 'completed' || game.status === 'dropped') return played ?? 'No time recorded';
  const left = hoursLeft(game);
  if (left === null) return played ?? 'Length not known';
  if (game.playSecs === 0) return `${Math.round(left)}h story`;
  return left > 0.5 ? `${Math.round(left)}h of story left` : 'Story nearly done';
}

/**
 * What to play, as a board: drag a game to where it belongs.
 *
 * One order is kept for every column, so moving a card inside one never
 * disturbs the rest. Games not owned yet sit below the board.
 */
export function Backlog({
  games,
  onOpen,
  onStatus,
  onAdd,
  onUpdate,
  onRemove,
  lookUp,
  syncLibrary,
  backlogOn,
  backlogOff,
  onMembership,
  myOrder,
  setMyOrder,
}: {
  games: Game[];
  onOpen: (id: string) => void;
  onStatus: (id: string, status: GameStatus) => void;
  onAdd: (game: Game) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  onRemove: (id: string) => void;
  /** Whether Orbit may ask the store for facts. */
  lookUp: boolean;
  syncLibrary: boolean;
  backlogOn: string[];
  backlogOff: string[];
  onMembership: (id: string, on: boolean) => void;
  myOrder: string[];
  setMyOrder: (ids: string[]) => void;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const [order, setOrder] = useState<BoardOrder>('mine');
  const [times, setTimes] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [suggested, setSuggested] = useState<string | null>(null);
  const change = (patch: Partial<BoardFilter>) => setFilter((current) => ({ ...current, ...patch }));

  const { owned, planned, elsewhere } = useMemo(() => {
    const listed = (game: Game) => onBacklogPage(game, syncLibrary, backlogOn, backlogOff);
    return {
      owned: games.filter((game) => !game.planned && listed(game)),
      planned: games.filter((game) => game.planned),
      elsewhere: games.filter((game) => inLibraryShelf(game) && !listed(game)),
    };
  }, [games, syncLibrary, backlogOn, backlogOff]);
  const listed = useMemo(() => [...owned, ...planned], [owned, planned]);

  const planning = usePlanning({ games, onAdd, onUpdate, lookUp });
  const nowOwned = useCallback((wish: Game, game: Game) => {
    onRemove(wish.id);
    onMembership(game.id, true);
  }, [onRemove, onMembership]);
  useListUpkeep({ games, listed, lookUp, onUpdate, onOwned: nowOwned });

  const sorted = useMemo(() => sortBoard(listed, order, myOrder), [listed, order, myOrder]);
  const shown = sorted.filter((game) => matchesBoard(game, filter));
  const inColumn = (status: GameStatus) => shown.filter((game) => !game.planned && game.status === status);
  const wishes = shown.filter((game) => game.planned);
  const filtered = filter.query !== '' || filter.length !== 'all' || filter.favorites;

  const { bind, dragging, spot } = useBoardDrag((id, { column, before }) => {
    const status = column as GameStatus;
    const game = games.find((candidate) => candidate.id === id);
    if (game && game.status !== status) onStatus(id, status);
    if (order !== 'mine') return;
    const ids = placeBefore(sorted.map((other) => other.id), id, before, inColumn(status).map((other) => other.id));
    // Games no longer on the page keep their place for when they come back.
    setMyOrder([...ids, ...myOrder.filter((other) => !ids.includes(other))]);
  });

  const upNext = owned.filter((game) => game.status === 'backlog');
  const pool = inColumn('backlog').filter((game) => !parseGameRelease(game).unreleased);
  const suggestion = games.find((game) => game.id === suggested);
  const suggest = () => setSuggested(pickOne(pool, suggested)?.id ?? null);

  return (
    <div className="orbit-page">
      <PageHead
        title="Backlog"
        meta={
          <>
            <HeadStat value={upNext.length} label="up next" />
            {totalLeft(upNext) > 0 && <HeadStat value={`${Math.round(totalLeft(upNext))}h`} label="of story to play" />}
            <span>Drag a game to where it belongs</span>
          </>
        }
      >
        <button type="button" className="orbit-btn-plain" onClick={() => setChoosing(true)}>From the library</button>
        <button type="button" className="orbit-btn-plain" onClick={() => planning.open(filter.query)}>
          <Plus className="size-4" strokeWidth={1.5} />
          Plan a game
        </button>
        <button type="button" className="orbit-btn-solid" onClick={suggest} disabled={pool.length === 0}>
          <Shuffle className="size-4" strokeWidth={1.5} />
          Pick one for me
        </button>
      </PageHead>

      {suggestion && (
        <Suggestion
          game={suggestion}
          onOpen={() => onOpen(suggestion.id)}
          onStart={() => {
            onStatus(suggestion.id, 'playing');
            setSuggested(null);
          }}
          onAnother={suggest}
          onClose={() => setSuggested(null)}
        />
      )}

      <div className="orbit-toolrow">
        <SearchField value={filter.query} onChange={(query) => change({ query })} placeholder="Search the backlog" />
        <Select value={filter.length} onChange={(length) => change({ length })} options={LENGTH_FILTERS} className="!w-36" ariaLabel="Story length" />
        <Select value={order} onChange={setOrder} options={BOARD_ORDERS} className="!w-44" ariaLabel="Order" />
        <button type="button" className="orbit-btn-plain" aria-pressed={filter.favorites} onClick={() => change({ favorites: !filter.favorites })}>
          <Heart className="size-4" strokeWidth={1.5} />
          Favorites
        </button>
        <button type="button" className="orbit-btn-plain" aria-pressed={times} onClick={() => setTimes(!times)}>
          <Timer className="size-4" strokeWidth={1.5} />
          All times
        </button>
        {filtered && <button type="button" className="orbit-btn-plain" onClick={() => setFilter(NO_FILTER)}>Clear</button>}
      </div>

      <div className="orbit-board" data-board="">
        {COLUMNS.map(({ status, title, empty }) => {
          const cards = inColumn(status);
          const left = status === 'playing' || status === 'backlog' ? Math.round(totalLeft(cards)) : 0;
          return (
            <BoardColumn
              key={status}
              id={status}
              title={title}
              figure={left > 0 ? `${count(cards)}, ${left}h left` : count(cards)}
              empty={filtered ? 'Nothing here matches.' : empty}
              games={cards}
              landing={spot?.column === status ? spot.before : undefined}
            >
              {(game) => (
                <BacklogCard
                  key={game.id}
                  game={game}
                  line={lineFor(game)}
                  times={times}
                  held={dragging === game.id}
                  onOpen={() => onOpen(game.id)}
                  {...bind(game.id)}
                />
              )}
            </BoardColumn>
          );
        })}
      </div>

      {wishes.length > 0 && (
        <section className="mt-11">
          <div className="orbit-section-head"><h2>Not yours yet</h2></div>
          <ul className="orbit-wishes">
            {wishes.map((game) => (
              <BacklogCard
                key={game.id}
                game={game}
                line={[lineFor(game), game.planPlatform].filter(Boolean).join(', ')}
                times={times}
                onOpen={() => planning.open(game)}
              />
            ))}
          </ul>
        </section>
      )}

      {choosing && (
        <GamePicker
          title="From the library"
          subtitle="They stay in the library as well. Taking one off the Backlog later does not delete it."
          games={elsewhere}
          onPick={(id) => onMembership(id, true)}
          onClose={() => setChoosing(false)}
        />
      )}
      {planning.dialog}
    </div>
  );
}
