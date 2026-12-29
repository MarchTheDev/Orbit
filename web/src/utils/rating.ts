/** Ratings are kept in half stars: 1 to 10, with 0 for not rated. */
export const STARS = [1, 2, 3, 4, 5] as const;

/** `4½ stars`, for reading out loud and for labels. */
export function ratingText(rating: number): string {
  if (rating <= 0) return 'Not rated';
  const whole = Math.floor(rating / 2);
  const amount = `${whole || ''}${rating % 2 ? '½' : ''}`;
  return `${amount} ${rating === 2 || rating === 1 ? 'star' : 'stars'}`;
}

/**
 * What a press on a star does.
 *
 * A mouse says which half it landed on. A key or a controller cannot, so
 * pressing the same star again steps down: whole, half, none.
 */
export function pressStar(rating: number, star: number, half: 'left' | 'right' | null): number {
  const whole = star * 2;
  if (half) {
    const next = half === 'left' ? whole - 1 : whole;
    return next === rating ? 0 : next;
  }
  if (rating === whole) return whole - 1;
  return rating === whole - 1 ? 0 : whole;
}
