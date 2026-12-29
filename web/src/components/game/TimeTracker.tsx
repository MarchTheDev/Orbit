import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Game } from '../../types';
import { fmtClock, parseDuration } from '../../utils/format';

interface Props {
  game: Game;
  /** When the running session started, in milliseconds, or null. */
  startedAt: number | null;
  now: number;
  /** Writes the total the player wants to see, in seconds. Rejects if refused. */
  onSetTotal: (totalSecs: number) => Promise<void>;
}

/** A duration the way it is typed in: `12h 30m`. */
function typed(totalSecs: number): string {
  const hours = Math.floor(totalSecs / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  if (!hours && !minutes) return `${totalSecs}s`;
  return [hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(' ');
}

/**
 * The total, and where it came from.
 *
 * Sessions are the record, so a corrected total does not change them. The
 * difference is kept beside them, which also works for a game with none.
 */
export function TimeTracker({ game, startedAt, now, onSetTotal }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const live = startedAt ? Math.floor((now - startedAt) / 1000) : 0;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const seconds = parseDuration(draft ?? '');
    if (seconds === null) {
      setProblem('That does not look like a playtime. Try 12h 30m, or 450.');
      return;
    }
    setSaving(true);
    setProblem(null);
    try {
      await onSetTotal(seconds);
      setDraft(null);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <div className="orbit-section-head">
        <h2>Playtime</h2>
        {draft === null && <button type="button" className="orbit-btn-plain" onClick={() => setDraft(typed(game.playSecs))}>Edit total</button>}
      </div>
      {draft === null ? (
        <p className="orbit-title">{fmtClock(game.playSecs + live)}</p>
      ) : (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => void save(event)}>
          <input
            autoFocus
            className="orbit-input min-w-32 flex-1"
            value={draft}
            onChange={(event) => { setDraft(event.target.value); setProblem(null); }}
            placeholder="12h 30m"
            aria-label="Total playtime"
            spellCheck={false}
          />
          <button type="submit" className="orbit-btn-solid" disabled={saving}>Save</button>
          <button type="button" className="orbit-btn-plain" onClick={() => { setDraft(null); setProblem(null); }}>Cancel</button>
          <p className="orbit-setnote">Your sessions stay as they are.</p>
        </form>
      )}
      {problem && <p role="alert" className="orbit-setproblem">{problem}</p>}
      <dl className="mt-4">
        {startedAt !== null && <div className="orbit-factrow"><dt>This session</dt><dd><b>{fmtClock(live)}</b></dd></div>}
        {game.sessionCount > 0 && <div className="orbit-factrow"><dt>Sessions</dt><dd><b>{game.sessionCount}</b></dd></div>}
        {game.longestSecs > 0 && <div className="orbit-factrow"><dt>Longest</dt><dd><b>{fmtClock(game.longestSecs)}</b></dd></div>}
        {game.manualPlaySecs > 0 && <div className="orbit-factrow"><dt>Played away from Orbit</dt><dd><b>{fmtClock(game.manualPlaySecs)}</b></dd></div>}
      </dl>
    </section>
  );
}
