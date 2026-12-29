import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Game } from '../../types';
import { Cover } from '../ui/Cover';

/** The game's box, standing beside its page the whole way down. */
export function GamePoster({ game, showArtwork, onBack, children }: { game: Game; showArtwork: boolean; onBack: () => void; children: ReactNode }) {
  const facts = [game.meta?.developer, game.meta?.releaseYear, game.meta?.genres?.slice(0, 2).join(', ')].filter(Boolean);
  return (
    <header className="orbit-poster" style={{ '--hue': game.hue } as React.CSSProperties}>
      {showArtwork && <Cover game={game} className="orbit-poster-art" fit="cover" loading="eager" />}
      <button type="button" className="orbit-poster-back" onClick={onBack}>
        <ArrowLeft className="size-4" strokeWidth={1.5} /> Back
      </button>
      <div className="orbit-poster-body">
        <h1>{game.title}</h1>
        {facts.length > 0 && <p>{facts.join(', ')}</p>}
        {children}
      </div>
    </header>
  );
}
