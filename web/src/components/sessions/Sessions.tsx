import { ChevronLeft, ChevronRight, Info, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { countSessions, deleteSession, libraryStats, listSessions } from '../../services/native';
import type { Game, Session, Stats } from '../../types';
import { fmtClock, fmtDateTime, fmtEndedBy, fmtMinutes } from '../../utils/format';
import { say } from '../../utils/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { Cover } from '../ui/Cover';
import { HeadStat, PageHead } from '../ui/Page';
import { Select } from '../ui/Select';
import { SessionForm } from './SessionForm';

const PAGE = 50;

const dayOf = (unixSeconds: number) =>
  new Date(unixSeconds * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (unixSeconds: number) => new Date(unixSeconds * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Every time a game was played, and time added by hand. */
export function Sessions({ games, onChanged, onOpenGame }: { games: Game[]; onChanged: () => void; onOpenGame: (id: string) => void }) {
  const [rows, setRows] = useState<Session[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [only, setOnly] = useState('');
  /** The session being corrected, or `new` for one being added. */
  const [form, setForm] = useState<Session | 'new' | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; row: Session } | null>(null);
  const [removing, setRemoving] = useState<Session | null>(null);

  const byId = useMemo(() => new Map(games.map((game) => [game.id, game])), [games]);
  const withSessions = useMemo(
    () => games.filter((game) => game.sessionCount > 0).sort((a, b) => a.title.localeCompare(b.title)),
    [games],
  );
  // Changes when a session starts, ends or is removed anywhere in the app.
  const recorded = games.reduce((sum, game) => sum + game.sessionCount, 0);

  const load = useCallback(async () => {
    const [found, count, totals] = await Promise.all([
      listSessions(PAGE, page * PAGE, only || undefined),
      countSessions(only || undefined),
      libraryStats(),
    ]);
    setRows(found);
    setTotal(count);
    setStats(totals);
  }, [page, only]);
  useEffect(() => {
    void load();
  }, [load, recorded]);
  useEffect(() => {
    if (only && !withSessions.some((game) => game.id === only)) setOnly('');
  }, [only, withSessions]);

  const changed = () => {
    onChanged();
    void load();
  };
  const remove = (row: Session) => {
    setRemoving(null);
    void deleteSession(row.id).then(changed).catch((reason) => say(String(reason).replace(/^Error:\s*/, ''), 'error'));
  };
  const menuItems = (row: Session): MenuItem[] => [
    { kind: 'label', label: row.gameTitle },
    { label: 'Edit session…', icon: Pencil, onSelect: () => setForm(row) },
    { label: 'Open the game', icon: Info, onSelect: () => onOpenGame(row.gameId) },
    { kind: 'sep' },
    { label: 'Delete session…', icon: Trash2, danger: true, onSelect: () => setRemoving(row) },
  ];
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="orbit-page">
      <PageHead
        title="Sessions"
        meta={stats && stats.sessionCount > 0 && (
          <>
            <HeadStat value={stats.sessionCount.toLocaleString()} label="in all" />
            <HeadStat value={fmtMinutes(stats.sessionSecs / stats.sessionCount / 60)} label="on average" />
            <HeadStat value={fmtMinutes(stats.longestSecs / 60)} label="the longest" />
            {stats.firstPlay && <span>since {dayOf(stats.firstPlay)}</span>}
          </>
        )}
      >
        <Select
          value={only}
          onChange={(id) => {
            setOnly(id);
            setPage(0);
          }}
          className="!w-56"
          ariaLabel="Whose sessions to show"
          options={[{ value: '', label: 'Every game' }, ...withSessions.map((game) => ({ value: game.id, label: game.title }))]}
        />
        <button type="button" className="orbit-btn-solid" onClick={() => setForm('new')} disabled={games.length === 0}>
          <Plus className="size-4" strokeWidth={1.5} />
          Add a session
        </button>
      </PageHead>

      {rows.length === 0 ? (
        <div className="orbit-empty">
          <strong>No sessions yet</strong>
          <span>Press Play on a game, or add time you played somewhere else.</span>
        </div>
      ) : (
        <table className="orbit-table">
          <thead>
            <tr>
              <th aria-label="Cover" />
              <th>Game</th>
              <th>Day</th>
              <th>Started</th>
              <th className="is-wide">How it ended</th>
              <th className="is-number">Length</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const game = byId.get(row.gameId);
              return (
                <tr
                  key={row.id}
                  data-orbit-session={row.id}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenu({ x: event.clientX, y: event.clientY, row });
                  }}
                >
                  <td className="is-cover">{game && <Cover game={game} className="orbit-table-cover" />}</td>
                  <td>
                    <button type="button" className="orbit-table-link" onClick={() => onOpenGame(row.gameId)}>{row.gameTitle}</button>
                    {(row.playthroughName || row.note) && <small>{[row.playthroughName, row.note].filter(Boolean).join(', ')}</small>}
                  </td>
                  <td>{dayOf(row.startedAt)}</td>
                  <td>{timeOf(row.startedAt)}</td>
                  <td className="is-wide">{fmtEndedBy(row.endedBy, row.manual)}</td>
                  <td className="is-number"><b title={fmtClock(row.durationSecs)}>{fmtMinutes(row.durationSecs / 60)}</b></td>
                  <td className="is-actions">
                    <button type="button" className="orbit-iconbtn" aria-label={`Edit the ${row.gameTitle} session`} onClick={() => setForm(row)}>
                      <Pencil className="size-4" strokeWidth={1.5} />
                    </button>
                    <button type="button" className="orbit-iconbtn" aria-label={`Delete the ${row.gameTitle} session`} onClick={() => setRemoving(row)}>
                      <Trash2 className="size-4" strokeWidth={1.5} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {pages > 1 && (
        <nav className="orbit-pager" aria-label="Pages of sessions">
          <button type="button" className="orbit-iconbtn" aria-label="Newer" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></button>
          <span>Page {page + 1} of {pages}</span>
          <button type="button" className="orbit-iconbtn" aria-label="Older" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></button>
        </nav>
      )}

      {form && <SessionForm session={form === 'new' ? undefined : form} games={games} onClose={() => setForm(null)} onSaved={changed} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.row)} onClose={() => setMenu(null)} />}
      {removing && (
        <ConfirmDialog
          title={`Delete ${removing.gameTitle} session?`}
          description={`This removes the ${fmtClock(removing.durationSecs)} session from ${fmtDateTime(removing.startedAt)}. The game's other sessions stay.`}
          confirmLabel="Delete session"
          onCancel={() => setRemoving(null)}
          onConfirm={() => remove(removing)}
        />
      )}
    </div>
  );
}
