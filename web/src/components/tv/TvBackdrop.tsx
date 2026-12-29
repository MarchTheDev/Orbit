import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Game } from '../../types';
import { useWideArt } from '../../hooks/useWideArt';
import type { TvPrefs } from '../../hooks/useTvPrefs';

/** Long enough that running along the row does not fetch every picture on it. */
const SETTLE_MS = 160;

/** The chosen game's wide picture, filling the screen behind the words. */
export function TvBackdrop({ game, dim }: { game: Game; dim: TvPrefs['dim'] }) {
  const [settled, setSettled] = useState(game);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(game), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [game]);
  const art = useWideArt(settled);
  return (
    <div className="orbit-tv-art" data-dim={dim} style={{ '--hue': game.hue } as CSSProperties} aria-hidden>
      {art && settled.id === game.id && <img key={art} src={art} alt="" draggable={false} />}
    </div>
  );
}
