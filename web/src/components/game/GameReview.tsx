import type { Game } from '../../types';
import { MarkdownEditor } from '../ui/Markdown';
import { StarInput } from '../ui/Stars';

/** What the player thought of it, kept apart from what critics did. */
export function GameReview({ game, onUpdate }: { game: Game; onUpdate: (patch: Partial<Game>) => void }) {
  return (
    <>
      <div className="orbit-section-head"><h2>Your review</h2></div>
      <StarInput rating={game.myRating ?? 0} onRate={(myRating) => onUpdate({ myRating })} />
      <MarkdownEditor value={game.review ?? ''} onChange={(review) => onUpdate({ review })} rows={4} placeholder="What stayed with you?" />
    </>
  );
}
