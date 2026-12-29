import { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Game, Session } from '../../types';
import { deleteSession, listSessions } from '../../services/native';
import { fmtClock, fmtDateTime } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const STEP = 5;

/** The newest sessions of one game, from the same rows the Sessions page shows. */
export function SessionHistory({
  game,
  onEdit,
  onChanged,
  reloadKey = 0,
}: {
  game: Game;
  onEdit: (session: Session) => void;
  /** A session was removed, so the numbers around this list need reading again. */
  onChanged: () => void;
  /** Goes up when a session is corrected, since the count stays the same then. */
  reloadKey?: number;
}) {
  const [rows, setRows] = useState<Session[]>([]);
  const [limit, setLimit] = useState(STEP);
  const [removing, setRemoving] = useState<Session | null>(null);

  const load = useCallback(() => {
    let alive = true;
    void listSessions(limit, 0, game.id).then((found) => alive && setRows(found));
    return () => {
      alive = false;
    };
  }, [game.id, limit]);
  useEffect(load, [load, game.sessionCount, reloadKey]);

  if (rows.length === 0) return <p className="orbit-setnote">Nothing yet. Press Play and the time is counted.</p>;
  return (
    <>
      <ul className="orbit-rows">
        {rows.map((session) => (
          <li key={session.id}>
            <div className="orbit-rows-main">
              <div>
                <strong className="orbit-num">{fmtClock(session.durationSecs)}</strong>
                <small>{[fmtDateTime(session.startedAt), session.playthroughName, session.note].filter(Boolean).join(', ')}</small>
              </div>
            </div>
            <button type="button" className="orbit-iconbtn" title="Change this session" aria-label={`Change the ${fmtClock(session.durationSecs)} session`} onClick={() => onEdit(session)}><Pencil /></button>
            <button type="button" className="orbit-iconbtn" title="Remove this session" aria-label={`Remove the ${fmtClock(session.durationSecs)} session`} onClick={() => setRemoving(session)}><Trash2 /></button>
          </li>
        ))}
      </ul>
      {game.sessionCount > rows.length && (
        <button type="button" className="orbit-btn-plain mt-2" onClick={() => setLimit((current) => current + STEP)}>Show more</button>
      )}
      {removing && (
        <ConfirmDialog
          title="Remove this session?"
          description={`${fmtClock(removing.durationSecs)} from ${fmtDateTime(removing.startedAt)} comes off the total.`}
          confirmLabel="Remove"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const { id } = removing;
            setRemoving(null);
            void deleteSession(id).then(() => {
              load();
              onChanged();
            });
          }}
        />
      )}
    </>
  );
}
