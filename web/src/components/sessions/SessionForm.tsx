import { useState, type FormEvent } from 'react';
import { DEFAULT_CATEGORY } from '../../data/categories';
import { logManualSession, updateSession } from '../../services/native';
import type { Game, Session } from '../../types';
import { fromLocalInput, toLocalInput } from '../../utils/format';
import { DateTimePicker } from '../ui/DateTimePicker';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

/**
 * One sitting: correct a recorded one, or add time played somewhere Orbit
 * cannot see, such as a console.
 */
export function SessionForm({
  session,
  games = [],
  onClose,
  onSaved,
}: {
  /** The one to correct. Without it the form adds a new one. */
  session?: Session;
  /** Who a new one can be for. A single game is not asked about. */
  games?: Game[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const length = session?.durationSecs ?? 3600;
  const [gameId, setGameId] = useState(games[0]?.id ?? '');
  const [at, setAt] = useState(() => toLocalInput(session?.startedAt ?? Math.floor(Date.now() / 1000)));
  const [hours, setHours] = useState(Math.floor(length / 3600));
  const [minutes, setMinutes] = useState(Math.floor((length % 3600) / 60));
  const [note, setNote] = useState(session?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const secs = hours * 3600 + minutes * 60;
    if (!Number.isFinite(secs) || secs <= 0) return setError('A session has to be longer than zero.');
    const startedAt = fromLocalInput(at);
    if (startedAt === null) return setError('That is not a date.');
    try {
      // The category is not something anyone picks, so a row keeps what it had.
      if (session) await updateSession(session.id, startedAt, secs, session.category || DEFAULT_CATEGORY, note);
      else await logManualSession(gameId, startedAt, secs, DEFAULT_CATEGORY, note);
    } catch (reason) {
      return setError(reason instanceof Error ? reason.message : String(reason));
    }
    onSaved();
    onClose();
  };

  return (
    <Modal
      title={session ? 'Edit session' : 'Add a session'}
      subtitle={session ? session.gameTitle : 'For playing somewhere Orbit cannot see, such as a console or a handheld.'}
      onClose={onClose}
    >
      <form onSubmit={save} className="grid gap-4">
        {!session && games.length > 1 && (
          <label className="orbit-field">
            <span>Game</span>
            <Select value={gameId} onChange={setGameId} ariaLabel="Which game this time is for" options={games.map((game) => ({ value: game.id, label: game.title }))} />
          </label>
        )}
        <label className="orbit-field">
          <span>Started</span>
          <DateTimePicker value={at} onChange={setAt} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="orbit-field">
            <span>Hours</span>
            <input type="number" min={0} value={hours} onChange={(event) => setHours(Number(event.target.value))} className="orbit-input" />
          </label>
          <label className="orbit-field">
            <span>Minutes</span>
            <input type="number" min={0} max={59} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} className="orbit-input" />
          </label>
        </div>
        <label className="orbit-field">
          <span>Note</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did you get through?" className="orbit-input" />
        </label>
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="orbit-btn-plain" onClick={onClose}>Cancel</button>
          <button type="submit" className="orbit-btn-solid" disabled={!session && !gameId}>Save session</button>
        </div>
      </form>
    </Modal>
  );
}
