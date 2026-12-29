import { useMemo, useState, type PointerEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { DIAL, clampMinutes, gamesForTime } from '../../utils/timeFit';
import { Cover } from '../ui/Cover';

const KEY = 'orbit.home.minutes';
const SHOWN = 3;
/** The arc's box, its centre and its radius, in the drawing's own units. */
const BOX = { width: 300, height: 172, cx: 150, cy: 150, r: 122 };

function readMinutes(): number {
  const stored = Number(localStorage.getItem(KEY));
  return stored > 0 ? clampMinutes(stored) : DIAL.start;
}

/** How long have you got? A dial for the time, and the games that fit it. */
export function TimeDial({ games, onOpen }: { games: Game[]; onOpen: (id: string) => void }) {
  const [minutes, setMinutes] = useState(readMinutes);
  const [skip, setSkip] = useState(0);
  const fits = useMemo(() => gamesForTime(games, minutes), [games, minutes]);
  const shown = fits.length <= SHOWN ? fits : Array.from({ length: SHOWN }, (_, index) => fits[(skip + index) % fits.length]);

  const change = (next: number) => {
    const value = clampMinutes(next);
    setMinutes(value);
    setSkip(0);
    localStorage.setItem(KEY, String(value));
  };

  const turn = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = box.width / BOX.width;
    const angle = Math.atan2(BOX.cy * scale - (event.clientY - box.top), event.clientX - box.left - BOX.cx * scale);
    // Below the arc on the left the angle wraps round to the far end.
    const along = 1 - Math.max(0, angle < -Math.PI / 2 ? Math.PI : angle) / Math.PI;
    change(DIAL.min + along * (DIAL.max - DIAL.min));
  };

  const angle = Math.PI * (1 - (minutes - DIAL.min) / (DIAL.max - DIAL.min));
  const x = BOX.cx + BOX.r * Math.cos(angle);
  const y = BOX.cy - BOX.r * Math.sin(angle);
  const start = `M${BOX.cx - BOX.r} ${BOX.cy}A${BOX.r} ${BOX.r} 0 0 1`;

  return (
    <section className="orbit-dial" aria-labelledby="orbit-dial-title">
      <h2 id="orbit-dial-title" className="orbit-title-2">How long have you got?</h2>
      <div className="orbit-dial-arc">
        <input
          type="range"
          min={DIAL.min}
          max={DIAL.max}
          step={DIAL.step}
          value={minutes}
          aria-label="Time you have"
          aria-valuetext={fmtMinutes(minutes)}
          onChange={(event) => change(Number(event.target.value))}
        />
        <svg
          viewBox={`0 0 ${BOX.width} ${BOX.height}`}
          aria-hidden
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            turn(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) turn(event);
          }}
        >
          <path className="orbit-dial-track" d={`${start} ${BOX.cx + BOX.r} ${BOX.cy}`} />
          <path className="orbit-dial-fill" d={`${start} ${x} ${y}`} />
          <circle cx={x} cy={y} r="13" />
        </svg>
        <output className="orbit-figure-type">{fmtMinutes(minutes)}</output>
      </div>
      <ul className="orbit-dial-picks">
        {shown.map(({ game, reason }) => (
          <li key={game.id}>
            <button type="button" className="orbit-rowbtn" data-orbit-pad="tile" data-orbit-game={game.id} onClick={() => onOpen(game.id)}>
              <Cover game={game} className="orbit-rowcover" fit="cover" />
              <span>
                <strong>{game.title}</strong>
                <small>{reason}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {fits.length === 0 && <p className="orbit-quiet">Nothing you are playing or saving fits this. Try a little more time.</p>}
      {fits.length > SHOWN && (
        <button type="button" className="orbit-btn-plain orbit-dial-more" onClick={() => setSkip((current) => current + SHOWN)}>
          <RefreshCw className="size-4" strokeWidth={1.5} /> Show me others
        </button>
      )}
    </section>
  );
}
