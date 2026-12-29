import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { ActiveSession, Game, Session } from '../../types';
import { EditSession, LogSession } from '../SessionsView';
import { SessionHistory } from './SessionHistory';
import { TimeTracker } from './TimeTracker';

/** The game's total, and every session behind it. */
export function GameSessions({
  game,
  session,
  now,
  onSetPlaytime,
  onChanged,
}: {
  game: Game;
  /** The running session, when it is this game's. */
  session: ActiveSession | null;
  now: number;
  onSetPlaytime: (totalSecs: number) => Promise<void>;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Session | null>(null);
  const [logging, setLogging] = useState(false);
  const [version, setVersion] = useState(0);
  const changed = () => {
    setVersion((current) => current + 1);
    onChanged();
  };
  return (
    <div className="orbit-game-columns">
      <section>
        <div className="orbit-section-head">
          <h2>Session history</h2>
          <button type="button" className="orbit-btn-plain" onClick={() => setLogging(true)}>
            <Plus className="size-4" strokeWidth={1.5} /> Log time by hand
          </button>
        </div>
        <SessionHistory game={game} reloadKey={version} onEdit={setEditing} onChanged={changed} />
      </section>
      <aside>
        <TimeTracker game={game} startedAt={session?.startedAtMs ?? null} now={now} onSetTotal={onSetPlaytime} />
      </aside>
      {editing && (
        <EditSession
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}
      {logging && <LogSession games={[game]} initialGameId={game.id} onClose={() => setLogging(false)} onSaved={changed} />}
    </div>
  );
}
