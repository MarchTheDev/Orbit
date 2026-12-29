import { useEffect, useState } from 'react';
import type { Game } from '../types';
import { resolveWideArt, wideArtImmediateFallback } from '../utils/art';

/** The game's widest picture, or nothing while none has been found. */
export function useWideArt(game: Game): string | null {
  const [art, setArt] = useState(() => wideArtImmediateFallback(game));
  useEffect(() => {
    let alive = true;
    setArt(wideArtImmediateFallback(game));
    void resolveWideArt(game).then((src) => {
      if (alive) setArt(src);
    });
    return () => {
      alive = false;
    };
    // The game object is new every second while it runs; its artwork is not.
  }, [game.id, game.meta?.backgroundUrl, game.meta?.headerUrl, game.meta?.steamAppId]);
  return art;
}
