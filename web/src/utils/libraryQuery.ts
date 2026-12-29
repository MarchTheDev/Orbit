import type { Game, LibraryQuery, LibraryView, SortKey } from '../types';
import { inLibraryShelf } from './library';
import { isSteamGame } from './steam';

/** What the shelf shows before anything has been asked of it. */
export const EVERYTHING: LibraryQuery = {
  filter: 'all',
  status: null,
  genre: null,
  played: null,
  start: 'any',
  sort: 'title',
};

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'title', label: 'A to Z' },
  { value: 'lastPlayed', label: 'Last played' },
  { value: 'playtime', label: 'Playtime' },
  { value: 'added', label: 'Recently added' },
  { value: 'size', label: 'Size on disk' },
  { value: 'manual', label: 'My order' },
];

const STARTS: LibraryQuery['start'][] = ['any', 'steam', 'local', 'tracked'];
const STATUSES = ['playing', 'backlog', 'completed', 'dropped'];

/** Fill the gaps in a stored query, so an older or damaged one still opens. */
export function normalizeQuery(stored: Partial<LibraryQuery> | null | undefined): LibraryQuery {
  const value = stored ?? {};
  return {
    filter: value.filter === 'favorites' || value.filter === 'hidden' ? value.filter : 'all',
    status: value.status && STATUSES.includes(value.status) ? value.status : null,
    genre: typeof value.genre === 'string' && value.genre.trim() ? value.genre : null,
    played: typeof value.played === 'boolean' ? value.played : null,
    start: value.start && STARTS.includes(value.start) ? value.start : 'any',
    sort: SORT_OPTIONS.some((option) => option.value === value.sort) ? value.sort as SortKey : 'title',
  };
}

export function sameQuery(a: LibraryQuery, b: LibraryQuery): boolean {
  return (Object.keys(EVERYTHING) as (keyof LibraryQuery)[]).every((key) => a[key] === b[key]);
}

function hasGenre(game: Game, genre: string): boolean {
  const wanted = genre.trim().toLowerCase();
  return (game.meta?.genres ?? []).some((name) => name.trim().toLowerCase() === wanted);
}

function startsBy(game: Game, start: LibraryQuery['start']): boolean {
  if (start === 'steam') return isSteamGame(game);
  if (start === 'local') return game.launch.kind === 'executable' || game.launch.kind === 'wine';
  if (start === 'tracked') return game.launch.kind === 'none';
  return true;
}

export function matchesQuery(game: Game, query: LibraryQuery, text = ''): boolean {
  if (!inLibraryShelf(game)) return false;
  // Hidden games are only ever shown by the Hidden view.
  if (Boolean(game.hidden) !== (query.filter === 'hidden')) return false;
  if (query.filter === 'favorites' && !game.favorite) return false;
  if (query.status && game.status !== query.status) return false;
  if (query.genre && !hasGenre(game, query.genre)) return false;
  if (query.played !== null && query.played !== (game.playSecs > 0 || game.sessionCount > 0)) return false;
  if (!startsBy(game, query.start)) return false;
  return !text || game.title.toLowerCase().includes(text.trim().toLowerCase());
}

function comparator(sort: SortKey, order: readonly string[]): (a: Game, b: Game) => number {
  const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title);
  switch (sort) {
    case 'lastPlayed': return (a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '') || byTitle(a, b);
    case 'playtime': return (a, b) => b.playSecs - a.playSecs || byTitle(a, b);
    case 'added': return (a, b) => b.addedAt.localeCompare(a.addedAt) || byTitle(a, b);
    case 'size': return (a, b) => b.sizeBytes - a.sizeBytes || byTitle(a, b);
    case 'manual': {
      // Games the player has arranged come first; new ones wait at the end.
      const place = new Map(order.map((id, index) => [id, index]));
      const at = (game: Game) => place.get(game.id) ?? Number.POSITIVE_INFINITY;
      return (a, b) => (at(a) === at(b) ? byTitle(a, b) : at(a) - at(b));
    }
    default: return byTitle;
  }
}

export function queryLibrary(games: readonly Game[], query: LibraryQuery, text = '', order: readonly string[] = []): Game[] {
  return games.filter((game) => matchesQuery(game, query, text)).sort(comparator(query.sort, order));
}

/** The genres somebody owns, commonest first. */
export function genresOf(games: readonly Game[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const game of games) {
    if (!inLibraryShelf(game)) continue;
    for (const raw of game.meta?.genres ?? []) {
      const name = raw.trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
}

/** The views every library has. Saved ones are added after them. */
export const BUILT_IN_VIEWS: LibraryView[] = [
  { id: 'all', name: 'All games', query: EVERYTHING },
  { id: 'playing', name: 'Playing', query: { ...EVERYTHING, status: 'playing', sort: 'lastPlayed' } },
  { id: 'favorites', name: 'Favorites', query: { ...EVERYTHING, filter: 'favorites' } },
  { id: 'hidden', name: 'Hidden', query: { ...EVERYTHING, filter: 'hidden' } },
];

/** How much of the main story has been played, 0 to 1, or null when unknown. */
export function storyProgress(game: Game): number | null {
  const main = game.hltb?.main ?? 0;
  return main > 0 ? Math.min(1, game.playSecs / 3600 / main) : null;
}
