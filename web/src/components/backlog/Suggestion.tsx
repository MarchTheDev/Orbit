import { X } from 'lucide-react';
import type { Game } from '../../types';
import { Cover } from '../ui/Cover';

/** The game picked for someone who cannot choose. */
export function Suggestion({
  game,
  onOpen,
  onStart,
  onAnother,
  onClose,
}: {
  game: Game;
  onOpen: () => void;
  /** Moves it to Playing. */
  onStart: () => void;
  onAnother: () => void;
  onClose: () => void;
}) {
  const facts = [game.hltb?.main ? `${game.hltb.main}h story` : null, ...(game.meta?.genres ?? []).slice(0, 2)].filter(Boolean);
  return (
    <section className="orbit-suggestion" aria-label="Suggested game" aria-live="polite">
      <button type="button" onClick={onOpen} aria-label={`Open ${game.title}`}><Cover game={game} className="orbit-suggestion-cover" /></button>
      <div>
        <p>How about</p>
        <h2 className="orbit-title-2">{game.title}</h2>
        {facts.length > 0 && <p>{facts.join(', ')}</p>}
      </div>
      <button type="button" className="orbit-btn-solid" onClick={onStart}>Move to Playing</button>
      <button type="button" className="orbit-btn-plain" onClick={onAnother}>Another one</button>
      <button type="button" className="orbit-iconbtn" onClick={onClose} aria-label="Close the suggestion"><X className="size-4" strokeWidth={1.5} /></button>
    </section>
  );
}
