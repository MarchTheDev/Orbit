import type { Game } from '../types';
import type { SaveBackup } from '../services/native';

/** Games in the order they were dragged into. The rest follow by name. */
export function savesInOrder(games: Game[], order: string[] = []): Game[] {
  const place = new Map(order.map((id, index) => [id, index]));
  const at = (game: Game) => place.get(game.id) ?? Infinity;
  return [...games].sort((a, b) => {
    const [first, second] = [at(a), at(b)];
    return first === second ? a.title.localeCompare(b.title) : first - second;
  });
}

/**
 * The visible games in their new order, with hidden ones left where they were.
 *
 * A drag cannot see a hidden game, so it must not drop it out of the saved
 * order: showing it again would send it to the end.
 */
export function keepHiddenSlots(previous: string[], nextVisible: string[], hiddenIds: string[]): string[] {
  const hidden = new Set(hiddenIds);
  const queue = [...nextVisible];
  const result: string[] = [];
  for (const id of previous) {
    const next = hidden.has(id) ? id : queue.shift();
    if (next) result.push(next);
  }
  return [...new Set([...result, ...queue])];
}

/** When a copy was made, or null when the copy does not say. */
export function copyTime(backup: SaveBackup): Date | string | null {
  const written = backup.note
    ?.split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('When: '))
    ?.slice('When: '.length)
    .trim();
  if (written) return written;
  // A profile id can stand where the time goes, so an unlikely year is no time.
  const at = Number(backup.at);
  if (!Number.isFinite(at) || at <= 0) return null;
  const date = new Date(at > 1e12 ? at : at * 1000);
  const year = date.getFullYear();
  return year >= 2000 && year <= 2100 ? date : null;
}

export function copyWhen(backup: SaveBackup): string | null {
  const time = copyTime(backup);
  return time instanceof Date ? time.toLocaleString() : time;
}

/** Newest first, leaving out the copies that carry no time. */
export function datedCopies(backups: SaveBackup[]): { path: string; when: string }[] {
  return [...backups]
    .sort((a, b) => b.at - a.at)
    .flatMap((backup) => {
      const when = copyWhen(backup);
      return when ? [{ path: backup.path, when }] : [];
    });
}
