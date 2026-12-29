import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDragReorder } from '../../hooks/useDragReorder';
import type { OpenRun } from '../../hooks/useJournal';
import { usePlaythroughs } from '../../hooks/usePlaythroughs';
import { addGameLog, deleteGameLog, reorderGameLogs, updateGameLog } from '../../services/native';
import type { Game, GameLog } from '../../types';
import { cn } from '../../utils/cn';
import { fmtDateTime, shortDuration } from '../../utils/format';
import { moveInOrder } from '../../utils/reorder';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Markdown, MarkdownEditor } from '../ui/Markdown';
import { SearchField } from '../ui/SearchField';
import { Select } from '../ui/Select';
import { EntryEditor, type EntryText } from './EntryEditor';
import { PlaythroughBar } from './PlaythroughBar';

type Order = 'mine' | 'newest' | 'oldest' | 'longest';
const ORDERS: { value: Order; label: string }[] = [
  { value: 'mine', label: 'My order' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'longest', label: 'Most hours first' },
];
/** Entries before searching and sorting them is worth the room. */
const MANY = 3;

/** The day, and the time when one was given: midnight means none was. */
function when(unixSeconds: number): string {
  if (unixSeconds <= 0) return 'No date';
  const date = new Date(unixSeconds * 1000);
  if (date.getHours() || date.getMinutes()) return fmtDateTime(unixSeconds);
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function arranged(rows: GameLog[], order: Order, search: string): GameLog[] {
  const wanted = search.trim().toLowerCase();
  const found = rows.filter((row) => `${row.note} ${row.details ?? ''}`.toLowerCase().includes(wanted));
  if (order === 'mine') return found;
  if (order === 'longest') return found.sort((a, b) => b.secs - a.secs);
  const sign = order === 'newest' ? 1 : -1;
  return found.sort((a, b) => sign * (b.at - a.at || b.id - a.id));
}

/**
 * What the player wrote about one game: entries, then loose notes.
 *
 * Nothing here is measured by Orbit. `inJournal` names the parts for the
 * controller, which moves between them on the Journal page.
 */
export function GameJournal({
  game,
  onChanged,
  onNotes,
  onRun,
  addRequest,
  onAddHandled,
  inJournal = false,
}: {
  game: Game;
  /** An entry was written, corrected or removed. */
  onChanged?: () => void;
  onNotes: (notes: string) => void;
  onRun?: (run: OpenRun) => void;
  /** Changes when a new entry is asked for from outside. */
  addRequest?: number;
  onAddHandled?: () => void;
  inJournal?: boolean;
}) {
  const { runs, current, rows, busy, load, arrange, choose, add, remove, rename } = usePlaythroughs({ gameId: game.id, onRun, onNotes });
  const [order, setOrder] = useState<Order>('mine');
  const [search, setSearch] = useState('');
  /** The entry being written: an id, or `new`. */
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [asking, setAsking] = useState<{ title: string; description: string; action: string; run: () => void } | null>(null);
  const dirty = useRef(false);
  const setDirty = useCallback((next: boolean) => {
    dirty.current = next;
  }, []);

  /** Go ahead, asking first when something typed would be lost. */
  const leaving = (run: () => void) => {
    if (!dirty.current) return run();
    setAsking({ title: 'Discard what you wrote?', description: 'The entry you are writing has not been saved.', action: 'Discard', run });
  };
  const edit = (next: number | 'new' | null) => leaving(() => setEditing(next));

  useEffect(() => {
    if (addRequest === undefined) return;
    setEditing('new');
    onAddHandled?.();
    // One request, one new entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addRequest]);

  const save = async ({ at, secs, note, details }: EntryText) => {
    if (typeof editing === 'number') await updateGameLog(editing, at, secs, note, details);
    else await addGameLog(game.id, at, secs, note, details);
    setEditing(null);
    await load();
    onChanged?.();
  };

  const shown = useMemo(() => arranged([...rows], order, search), [rows, order, search]);
  const movable = order === 'mine' && !search.trim() && rows.length > 1;
  const list = useRef<HTMLOListElement>(null);
  const { bind, dragging } = useDragReorder(
    movable
      ? (from, to, after) => {
          const ids = moveInOrder(rows.map((row) => String(row.id)), from, to, after).map(Number);
          arrange(ids);
          void reorderGameLogs(game.id, ids).catch(() => load());
        }
      : undefined,
    { container: list },
  );
  const editor = (entry?: GameLog) => <EntryEditor entry={entry} onSave={save} onCancel={() => edit(null)} onDirty={setDirty} />;

  return (
    <section className="orbit-gamejournal">
      <div className="orbit-runsrow">
        <PlaythroughBar
          runs={runs}
          current={current}
          busy={busy}
          onChoose={(run) => leaving(() => {
            setEditing(null);
            choose(run);
          })}
          onAdd={(name) => leaving(() => {
            setEditing(null);
            void add(name);
          })}
          onRename={(id, name) => void rename(id, name)}
          onRemove={(run) => setAsking({
            title: `Remove ${run.name}?`,
            description: 'Its entries and notes go with it. Time already counted stays on the game.',
            action: 'Remove playthrough',
            run: () => {
              setEditing(null);
              void remove(run).then(onChanged);
            },
          })}
        />
        {!inJournal && editing !== 'new' && (
          <button type="button" className="orbit-btn-solid" onClick={() => edit('new')}>
            <Plus className="size-4" strokeWidth={1.5} />
            Write a note
          </button>
        )}
      </div>

      <div data-orbit-pad-zone={inJournal ? 'journal-logs' : undefined} data-orbit-pad-game={inJournal ? game.id : undefined}>
        {rows.length > MANY && (
          <div className="orbit-toolrow">
            <SearchField value={search} onChange={setSearch} placeholder="Search entries" />
            <Select value={order} onChange={setOrder} options={ORDERS} className="!w-44" ariaLabel="Order of the entries" />
          </div>
        )}
        {editing === 'new' && editor()}
        {rows.length === 0 && editing !== 'new' && (
          <div className="orbit-empty">
            <strong>Nothing written yet</strong>
            <span>A boss you beat, a choice you made, where you left off.</span>
          </div>
        )}
        {rows.length > 0 && shown.length === 0 && <p className="orbit-quiet">Nothing here mentions “{search.trim()}”.</p>}
        <ol ref={list} className="orbit-entries">
          {shown.map((row) => editing === row.id ? <li key={row.id}>{editor(row)}</li> : (
            <li key={row.id} {...bind(String(row.id))} className={cn(movable && 'is-movable', dragging === String(row.id) && 'is-held')}>
              <time>{when(row.at)}</time>
              <article>
                <button type="button" data-orbit-pad={inJournal ? 'journal-entry' : undefined} onClick={() => edit(row.id)} title="Edit this entry">
                  {row.note || 'A moment without words'}
                </button>
                {row.details && <Markdown text={row.details} className="orbit-feed-details" />}
                {row.secs > 0 && <small>{shortDuration(row.secs)} in</small>}
              </article>
              <span className="orbit-entry-tools">
                <button type="button" className="orbit-iconbtn" aria-label="Edit this entry" onClick={() => edit(row.id)}><Pencil className="size-4" strokeWidth={1.5} /></button>
                <button
                  type="button"
                  className="orbit-iconbtn"
                  aria-label="Remove this entry"
                  onClick={() => setAsking({
                    title: 'Remove this entry?',
                    description: row.note || 'It has no words, only a day.',
                    action: 'Remove entry',
                    run: () => void deleteGameLog(row.id).then(load).then(onChanged),
                  })}
                >
                  <Trash2 className="size-4" strokeWidth={1.5} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div data-orbit-pad-zone={inJournal ? 'journal-notes' : undefined}>
        <h3 className="orbit-title-2">{runs.length > 1 && current ? `Notes for ${current.name}` : 'Notes'}</h3>
        <MarkdownEditor value={game.notes} onChange={onNotes} rows={6} placeholder="Where you left off, builds, codes, anything to keep at hand" />
      </div>

      {asking && (
        <ConfirmDialog
          title={asking.title}
          description={asking.description}
          confirmLabel={asking.action}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            asking.run();
          }}
        />
      )}
    </section>
  );
}
