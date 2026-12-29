import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Game } from '../../types';
import { resolveWideArt, wideArtImmediateFallback } from '../../utils/art';
import { Cover } from '../ui/Cover';

/** The game's widest picture, or nothing while none has been found. */
function useWideArt(game: Game): string | null {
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

/**
 * The top of a game's page: its artwork, its cover, its name and Play.
 *
 * A game with no wide picture gets a plain wash of its own hue, so the page
 * keeps its shape without borrowing another game's art.
 */
export function GameHero({ game, showArtwork, onBack, children }: { game: Game; showArtwork: boolean; onBack: () => void; children: ReactNode }) {
  const art = useWideArt(game);
  const facts = [game.meta?.developer, game.meta?.releaseYear, game.meta?.genres?.slice(0, 3).join(', ')].filter(Boolean);
  return (
    <header className="orbit-hero" style={{ '--hue': game.hue } as React.CSSProperties}>
      {showArtwork && art && <img key={art} className="orbit-hero-art" src={art} alt="" draggable={false} />}
      <button type="button" className="orbit-hero-back" onClick={onBack}>
        <ArrowLeft className="size-4" strokeWidth={1.5} /> Back
      </button>
      <div className="orbit-hero-body">
        <Cover game={game} className="orbit-hero-cover" loading="eager" />
        <div className="min-w-0 flex-1">
          <h1>{game.title}</h1>
          {facts.length > 0 && <p>{facts.join(' · ')}</p>}
          <div className="orbit-hero-actions">{children}</div>
        </div>
      </div>
    </header>
  );
}
