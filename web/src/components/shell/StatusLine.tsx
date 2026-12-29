import { LoaderCircle, Square } from 'lucide-react';
import type { ActiveSession } from '../../types';
import { fmtClock } from '../../utils/format';

/** The game that is running, with its clock and a way to stop it. */
export function SessionBar({ session, now, onOpen, onStop }: { session: ActiveSession; now: number; onOpen: () => void; onStop: () => void }) {
  return (
    <div className="orbit-sessionbar">
      <button type="button" className="orbit-sessionbar-game" onClick={onOpen}>
        <span className="orbit-live-dot" />
        {session.gameTitle}
      </button>
      <span className="orbit-sessionbar-clock">{fmtClock(Math.max(0, Math.floor((now - session.startedAtMs) / 1000)))}</span>
      <button type="button" className="orbit-btn-plain" onClick={onStop}>
        <Square className="size-3" fill="currentColor" strokeWidth={0} /> Stop
      </button>
    </div>
  );
}

/** What Orbit is busy with, or what went wrong starting a game. */
export function StatusLine({ error, starting, lookingUp }: { error: string | null; starting: string | null; lookingUp: number }) {
  return (
    <>
      {error && <p className="orbit-statusline is-error" role="alert">{error}</p>}
      {!error && starting && <p className="orbit-statusline">{starting}</p>}
      {lookingUp > 0 && (
        <p className="orbit-statusline is-corner">
          <LoaderCircle className="size-3.5 animate-spin" /> Looking up {lookingUp} {lookingUp === 1 ? 'game' : 'games'}
        </p>
      )}
    </>
  );
}
