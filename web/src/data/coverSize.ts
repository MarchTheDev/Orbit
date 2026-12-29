export const MIN_COVER_WIDTH = 110;
export const MAX_COVER_WIDTH = 240;
export const DEFAULT_COVER_WIDTH = 160;

/**
 * The width a cover is drawn at, from a setting that used to be a percentage.
 *
 * Older copies stored 70 to 170, a percentage of a 150px tile, under the same
 * key. A pixel width is never below 110, so anything smaller is read as one.
 */
export function coverWidthFromSetting(value?: number): number {
  if (!value) return DEFAULT_COVER_WIDTH;
  const pixels = value < MIN_COVER_WIDTH ? Math.round(150 * (value / 100)) : Math.round(value);
  return Math.min(MAX_COVER_WIDTH, Math.max(MIN_COVER_WIDTH, pixels));
}
