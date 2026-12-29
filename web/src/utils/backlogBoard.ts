import { statusLabel } from '../data/status';
import type { Game, GameStatus } from '../types';

/** The board's columns, in the order a game moves through them. */
export const COLUMNS: { status: GameStatus; title: string; empty: string }[] = ([
  { status: 'playing', empty: 'Drag a game here when you start it.' },
  { status: 'backlog', empty: 'Plan a game, or bring one over from the library.' },
  { status: 'completed', empty: 'Games you finish land here.' },
  { status: 'dropped', empty: 'For the ones that were not for you.' },
] as const).map((column) => ({ ...column, title: statusLabel(column.status) }));

export type BoardOrder = 'mine' | 'shortest' | 'longest' | 'added';
export const BOARD_ORDERS: { value: BoardOrder; label: string }[] = [
  { value: 'mine', label: 'My order' },
  { value: 'shortest', label: 'Shortest first' },
  { value: 'longest', label: 'Longest first' },
  { value: 'added', label: 'Recently added' },
];

export type LengthFilter = 'all' | 'quick' | 'medium' | 'long';
export const LENGTH_FILTERS: { value: LengthFilter; label: string }[] = [
  { value: 'all', label: 'Any length' },
  { value: 'quick', label: 'Up to 10h' },
  { value: 'medium', label: '10 to 30h' },
  { value: 'long', label: 'Over 30h' },
];

export interface BoardFilter {
  query: string;
  length: LengthFilter;
  favorites: boolean;
}

const story = (game: Game) => game.hltb?.main ?? 0;

/** Hours of the main story still to play, or null when its length is unknown. */
export const hoursLeft = (game: Game): number | null =>
  story(game) > 0 ? Math.max(0, story(game) - game.playSecs / 3600) : null;

export const totalLeft = (games: Game[]) => games.reduce((sum, game) => sum + (hoursLeft(game) ?? 0), 0);

const fitsLength = (hours: number, length: LengthFilter) =>
  length === 'all' ||
  (hours > 0 && (length === 'quick' ? hours <= 10 : length === 'medium' ? hours > 10 && hours <= 30 : hours > 30));

export function matchesBoard(game: Game, { query, length, favorites }: BoardFilter): boolean {
  const wanted = query.trim().toLowerCase();
  const words = [game.title, game.meta?.developer, ...(game.meta?.genres ?? []), game.planPlatform].join(' ').toLowerCase();
  return words.includes(wanted) && fitsLength(story(game), length) && (!favorites || game.favorite);
}

export function sortBoard(games: Game[], order: BoardOrder, mine: string[]): Game[] {
  const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title);
  if (order === 'added') return [...games].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  if (order === 'mine') {
    const place = new Map(mine.map((id, index) => [id, index]));
    const at = (game: Game) => place.get(game.id) ?? mine.length;
    return [...games].sort((a, b) => at(a) - at(b) || byTitle(a, b));
  }
  const sign = order === 'shortest' ? 1 : -1;
  // A game nobody has timed goes last either way.
  const key = (game: Game) => (story(game) > 0 ? sign * story(game) : Number.MAX_VALUE);
  return [...games].sort((a, b) => key(a) - key(b) || byTitle(a, b));
}

/** A game to play next, other than the one already suggested if there is a choice. */
export function pickOne(games: Game[], last: string | null): Game | null {
  const others = games.filter((game) => game.id !== last);
  const pool = others.length > 0 ? others : games;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}
