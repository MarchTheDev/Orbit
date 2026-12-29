import { useState, type MouseEvent, type PointerEvent } from 'react';
import { STARS, pressStar, ratingText } from '../../utils/rating';
import { cn } from '../../utils/cn';

const SHAPE = 'M12 2.5l2.9 6.2 6.7.8-5 4.6 1.4 6.7-6-3.4-6 3.4 1.4-6.7-5-4.6 6.7-.8z';

/** One star, filled to 0, 1 or 2 halves. */
function Star({ halves }: { halves: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d={SHAPE} />
      {halves > 0 && <path d={SHAPE} className="is-on" style={halves === 1 ? { clipPath: 'inset(0 50% 0 0)' } : undefined} />}
    </svg>
  );
}

const halvesOf = (rating: number, star: number) => Math.max(0, Math.min(2, rating - (star - 1) * 2));

/** A rating to read. */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  return (
    <span role="img" aria-label={ratingText(rating)} className={cn('orbit-stars', className)}>
      {STARS.map((star) => <Star key={star} halves={halvesOf(rating, star)} />)}
    </span>
  );
}

const sideOf = (event: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>): 'left' | 'right' => {
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left + box.width / 2 ? 'left' : 'right';
};

/** A rating to give. Pointing at a star shows what a press would leave. */
export function StarInput({ rating, onRate }: { rating: number; onRate: (rating: number) => void }) {
  const [preview, setPreview] = useState<number | null>(null);
  return (
    <div className="orbit-starinput">
      <div role="group" aria-label={`Your rating: ${ratingText(rating)}`} className="orbit-stars" onPointerLeave={() => setPreview(null)}>
        {STARS.map((star) => (
          <button
            key={star}
            type="button"
            aria-label={ratingText(star * 2)}
            aria-pressed={Math.ceil(rating / 2) === star}
            onPointerMove={(event) => event.pointerType === 'mouse' && setPreview(star * 2 - (sideOf(event) === 'left' ? 1 : 0))}
            onClick={(event) => {
              setPreview(null);
              // A press without a pointer behind it has no clicks to count.
              onRate(pressStar(rating, star, event.detail > 0 ? sideOf(event) : null));
            }}
          >
            <Star halves={halvesOf(preview ?? rating, star)} />
          </button>
        ))}
      </div>
      <span aria-live="polite">{ratingText(preview ?? rating)}</span>
    </div>
  );
}
