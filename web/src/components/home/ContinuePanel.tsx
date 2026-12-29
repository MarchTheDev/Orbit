import { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';
import type { Game } from '../../types';
import { useWideArt } from '../../hooks/useWideArt';
import { listGameLogs } from '../../services/native';
import { fmtDate, fmtMinutes } from '../../utils/format';

/** The last thing written about a game, so you know where you left off. */
function useLastNote(game: Game): string {
  const [note, setNote] = useState('');
  useEffect(() => {
    let alive = true;
    setNote('');
    void listGameLogs(game.id)
      .then((logs) => {
        const last = logs.reduce<(typeof logs)[number] | null>((best, log) => (log.note.trim() && (!best || log.at > best.at) ? log : best), null);
        if (alive && last) setNote(last.note.trim());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [game.id]);
  return note || game.notes.trim().split('\n')[0];
}

function progressLine(game: Game): string {
  const main = game.hltb?.main ?? 0;
  const played = fmtMinutes(game.playSecs / 60);
  if (game.playSecs <= 0) return main > 0 ? `Not started, ${main} h story` : 'Not started';
  return main > 0 && game.playSecs / 3600 < main ? `${played} of a ${main} h story` : `${played} played`;
}

/** The game you were in last, with everything needed to go back to it. */
export function ContinuePanel({
  game,
  running,
  showArtwork,
  onPlay,
  onStop,
  onOpen,
}: {
  game: Game;
  running: boolean;
  showArtwork: boolean;
  onPlay: (game: Game) => void;
  onStop: () => void;
  onOpen: (id: string) => void;
}) {
  const art = useWideArt(game);
  const note = useLastNote(game);
  return (
    <section className="orbit-continue" data-orbit-game={game.id} style={{ '--hue': game.hue } as React.CSSProperties}>
      {showArtwork && art && <img key={art} src={art} alt="" draggable={false} />}
      <div>
        <h1>{game.title}</h1>
        {note && <p className="orbit-continue-note">{note}</p>}
        <p className="orbit-continue-facts">
          {progressLine(game)}
          {game.lastPlayed && `, last played ${fmtDate(game.lastPlayed)}`}
        </p>
        <div className="orbit-continue-actions">
          <button type="button" className={running ? 'orbit-play is-stop' : 'orbit-play'} data-orbit-play="" onClick={() => (running ? onStop() : onPlay(game))}>
            {running
              ? <><Square className="size-3.5" fill="currentColor" strokeWidth={0} /> Stop</>
              : <><Play className="size-4" fill="currentColor" strokeWidth={0} /> Play</>}
          </button>
          <button type="button" className="orbit-play is-stop" onClick={() => onOpen(game.id)}>Open</button>
        </div>
      </div>
    </section>
  );
}
