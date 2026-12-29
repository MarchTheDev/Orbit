import { Ellipsis, Eraser, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useJournal } from '../../hooks/useJournal';
import { clearPlaythroughLogs } from '../../services/native';
import { rememberPlaythrough } from '../../services/playthroughs';
import type { Game } from '../../types';
import { inLibraryShelf } from '../../utils/library';
import { say } from '../../utils/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { Cover } from '../ui/Cover';
import { GamePicker } from '../ui/GamePicker';
import { HeadStat, PageHead } from '../ui/Page';
import { GameJournal } from './GameJournal';
import { JournalFeed } from './JournalFeed';
import { JournalGames } from './JournalGames';

type Ask =
  | { kind: 'leave'; game: Game }
  | { kind: 'entries' | 'notes'; game: Game; run: { id: string; name: string } };

const wording = {
  leave: () => ['', 'This takes the game off this page only. Its entries, notes, sessions and library record stay.', 'Remove from Journal'],
  entries: (run: string) => [`entries on ${run}`, `This removes the entries of ${run} only. Notes, sessions and other playthroughs stay.`, 'Clear entries'],
  notes: (run: string) => [`notes on ${run}`, `This clears the notes of ${run} only. Entries, sessions and other playthroughs stay.`, 'Clear notes'],
} as const;

/** What was written about every game, and the place to write more. */
export function Journal({
  games,
  allGames,
  onMembership,
  onUpdate,
  onEditGame,
  onOpenGame,
  order,
  onOrder,
  focusRequest,
}: {
  /** The games kept in the Journal. */
  games: Game[];
  allGames: Game[];
  onMembership: (id: string, on: boolean) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  onEditGame: (id: string) => void;
  onOpenGame: (id: string) => void;
  /** The order the games were dragged into, as ids. */
  order: string[];
  onOrder: (ids: string[]) => void;
  /** Asked from elsewhere, such as the command palette, to open one game. */
  focusRequest: { id: string; token: number } | null;
}) {
  const { logs, total, counts, runOf, reportRun, refresh, version } = useJournal(games);
  const [selectedId, setSelectedId] = useState<string | null>(focusRequest?.id ?? null);
  /** Changes each time a new entry is asked for. */
  const [writing, setWriting] = useState<{ id: string; token: number } | null>(null);
  const [picking, setPicking] = useState<'write' | 'add' | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    if (focusRequest) setSelectedId(focusRequest.id);
  }, [focusRequest]);

  const sorted = useMemo(() => {
    const place = new Map(order.map((id, index) => [id, index]));
    const at = (game: Game) => place.get(game.id) ?? order.length;
    const written = (game: Game) => (order.length === 0 ? counts.get(game.id)?.count ?? 0 : 0);
    return [...games].sort((a, b) => at(a) - at(b) || written(b) - written(a) || a.title.localeCompare(b.title));
  }, [games, order, counts]);

  const byId = (id: string | null | undefined) => games.find((game) => game.id === id) ?? null;
  const selected = byId(selectedId);
  const entries = useMemo(() => {
    const kept = new Set(games.map((game) => game.id));
    return (logs ?? []).filter((log) => kept.has(log.gameId)).length;
  }, [logs, games]);

  const write = (id: string) => {
    setSelectedId(id);
    setWriting({ id, token: Date.now() });
    setPicking(null);
  };
  const openMenu = (event: MouseEvent, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, id });
  };
  const menuItems = (game: Game): MenuItem[] => {
    const run = runOf(game.id);
    return [
      { kind: 'label', label: game.title },
      { label: 'Write a note', icon: Plus, onSelect: () => write(game.id) },
      { label: 'Edit game…', icon: Pencil, onSelect: () => onEditGame(game.id) },
      { kind: 'sep' },
      { label: 'Clear entries…', icon: Eraser, danger: true, disabled: !run, onSelect: () => run && setAsk({ kind: 'entries', game, run }) },
      { label: 'Clear notes…', icon: Eraser, danger: true, disabled: !run, onSelect: () => run && setAsk({ kind: 'notes', game, run }) },
      { label: 'Remove from Journal…', icon: Trash2, danger: true, onSelect: () => setAsk({ kind: 'leave', game }) },
    ];
  };
  const confirmed = (what: Ask) => {
    setAsk(null);
    if (what.kind === 'leave') {
      onMembership(what.game.id, false);
    } else if (what.kind === 'entries') {
      void clearPlaythroughLogs(what.game.id, what.run.id).then(refresh).catch((reason) => say(String(reason).replace(/^Error:\s*/, ''), 'error'));
    } else {
      // Named first, so the empty notes land on this playthrough even if
      // switching to another one is still on its way.
      rememberPlaythrough(what.game.id, what.run.id);
      onUpdate(what.game.id, { notes: '' });
    }
  };

  const menuGame = byId(menu?.id);
  const [subject, description, action] = ask ? wording[ask.kind](ask.kind === 'leave' ? '' : ask.run.name) : [];

  return (
    <div className="orbit-page">
      <PageHead
        title="Journal"
        meta={
          <>
            <HeadStat value={entries} label={entries === 1 ? 'entry' : 'entries'} />
            <HeadStat value={games.length} label={games.length === 1 ? 'game' : 'games'} />
            {logs && total > logs.length && <span>the latest {logs.length.toLocaleString()} of {total.toLocaleString()}</span>}
          </>
        }
      >
        <button
          type="button"
          className="orbit-btn-solid"
          onClick={() => (selected ? write(selected.id) : setPicking(games.length > 0 ? 'write' : 'add'))}
        >
          <NotebookPen className="size-4" strokeWidth={1.5} />
          Write a note
        </button>
      </PageHead>

      <div className="orbit-journal">
        <JournalGames
          games={sorted}
          counts={counts}
          entries={entries}
          selected={selected?.id ?? null}
          onSelect={setSelectedId}
          onMenu={openMenu}
          onOrder={onOrder}
          onAdd={() => setPicking('add')}
        />
        <div className="min-w-0">
          {selected ? (
            <>
              <header className="orbit-journalhead">
                <button type="button" onClick={() => onOpenGame(selected.id)} aria-label={`Open ${selected.title}`}>
                  <Cover game={selected} className="orbit-journalhead-cover" />
                </button>
                <h2 className="orbit-title">{selected.title}</h2>
                <button type="button" className="orbit-iconbtn" aria-label={`More for ${selected.title}`} aria-haspopup="menu" onClick={(event) => openMenu(event, selected.id)}>
                  <Ellipsis className="size-4" strokeWidth={1.5} />
                </button>
              </header>
              <GameJournal
                key={`${selected.id}-${version}`}
                game={selected}
                onChanged={refresh}
                onRun={reportRun}
                onNotes={(notes) => onUpdate(selected.id, { notes })}
                addRequest={writing?.id === selected.id ? writing.token : undefined}
                onAddHandled={() => setWriting(null)}
                inJournal
              />
            </>
          ) : logs && <JournalFeed logs={logs} games={games} onOpen={setSelectedId} />}
        </div>
      </div>

      {picking === 'write' && (
        <GamePicker title="Write about which game?" subtitle="The note goes on its current playthrough." action="Write" games={sorted} onPick={write} onClose={() => setPicking(null)} />
      )}
      {picking === 'add' && (
        <GamePicker
          title="Add games to the Journal"
          subtitle="Only the ones you want to write about. Nothing is written for you."
          games={allGames.filter((game) => inLibraryShelf(game) && !games.includes(game))}
          onPick={(id) => onMembership(id, true)}
          onClose={() => setPicking(null)}
        />
      )}
      {menu && menuGame && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menuGame)} onClose={() => setMenu(null)} />}
      {ask && (
        <ConfirmDialog
          title={ask.kind === 'leave' ? `Remove ${ask.game.title} from the Journal?` : `Clear ${ask.game.title}'s ${subject}?`}
          description={description}
          confirmLabel={action}
          onCancel={() => setAsk(null)}
          onConfirm={() => confirmed(ask)}
        />
      )}
    </div>
  );
}
