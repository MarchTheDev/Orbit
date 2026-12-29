import type { Game } from '../types';

/** What can be changed on several games at once. Each is safe to put back. */
export type BulkPatch = Partial<Pick<Game, 'status' | 'favorite' | 'hidden' | 'myRating'>>;

/** What a game that never had the field is taken to have. */
const UNSET = { status: 'backlog', favorite: false, hidden: false, myRating: 0 } as const;

export interface GameChange {
  id: string;
  patch: BulkPatch;
}

/**
 * The changes an edit makes, and the ones that undo it.
 *
 * Games that already have the wanted value are left out of both, so undo
 * restores exactly what the edit touched.
 */
export function planBulkEdit(games: readonly Game[], patch: BulkPatch): { apply: GameChange[]; undo: GameChange[] } {
  const keys = Object.keys(patch) as (keyof BulkPatch)[];
  const apply: GameChange[] = [];
  const undo: GameChange[] = [];
  for (const game of games) {
    const changed = keys.filter((key) => (game[key] ?? UNSET[key]) !== patch[key]);
    if (changed.length === 0) continue;
    apply.push({ id: game.id, patch: Object.fromEntries(changed.map((key) => [key, patch[key]])) });
    undo.push({ id: game.id, patch: Object.fromEntries(changed.map((key) => [key, game[key] ?? UNSET[key]])) });
  }
  return { apply, undo };
}
