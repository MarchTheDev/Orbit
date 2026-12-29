import { PROTON_TIERS } from '../data/protonTiers';
import type { Game, LibraryQuery, LibraryView, ProtonTier, SortKey } from '../types';
import { STATUS_OPTIONS, statusLabel } from '../data/status';
import { inLibraryShelf } from './library';
import { reportOf } from './protonDb';
import { isSteamGame } from './steam';

/** What the shelf shows before anything has been asked of it. */
export const EVERYTHING: LibraryQuery = {
  filter: 'all',
  status: null,
  genre: null,
  played: null,
  start: 'any',
  length: 'any',
  rated: 'any',
  proton: 'any',
  sort: 'title',
};

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'title', label: 'A to Z' },
  { value: 'lastPlayed', label: 'Last played' },
  { value: 'playtime', label: 'Playtime' },
  { value: 'added', label: 'Recently added' },
  { value: 'size', label: 'Size on disk' },
  { value: 'rating', label: 'Your rating' },
  { value: 'manual', label: 'My order' },
];

export const START_LABELS: Record<Exclude<LibraryQuery['start'], 'any'>, string> = {
  steam: 'Steam',
  lutris: 'Lutris',
  rom: 'ROMs',
  local: 'This PC',
  tracked: 'Timed by hand',
};
export const LENGTH_LABELS: Record<Exclude<LibraryQuery['length'], 'any'>, string> = {
  short: 'Under 10 h',
  medium: '10 to 30 h',
  long: 'Over 30 h',
  unknown: 'Not known',
};
export const RATED_LABELS: Record<Exclude<LibraryQuery['rated'], 'any'>, string> = {
  high: '4 stars and up',
  low: 'Under 4 stars',
  none: 'Not rated',
};
const STATUSES = ['playing', 'backlog', 'completed', 'dropped'];

/** Fill the gaps in a stored query, so an older or damaged one still opens. */
export function normalizeQuery(stored: Partial<LibraryQuery> | null | undefined): LibraryQuery {
  const value = stored ?? {};
  return {
    filter: value.filter === 'favorites' || value.filter === 'hidden' ? value.filter : 'all',
    status: value.status && STATUSES.includes(value.status) ? value.status : null,
    genre: typeof value.genre === 'string' && value.genre.trim() ? value.genre : null,
    played: typeof value.played === 'boolean' ? value.played : null,
    start: value.start && value.start in START_LABELS ? value.start : 'any',
    length: value.length && value.length in LENGTH_LABELS ? value.length : 'any',
    rated: value.rated && value.rated in RATED_LABELS ? value.rated : 'any',
    proton: value.proton && value.proton in PROTON_TIERS ? value.proton : 'any',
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

/** What starts this game. */
export function startOf(game: Game): Exclude<LibraryQuery['start'], 'any'> {
  if (isSteamGame(game)) return 'steam';
  if (game.launch.kind === 'lutris' || game.launch.kind === 'rom') return game.launch.kind;
  return game.launch.kind === 'none' ? 'tracked' : 'local';
}

export function lengthOf(game: Game): Exclude<LibraryQuery['length'], 'any'> {
  const main = game.hltb?.main ?? 0;
  if (main <= 0) return 'unknown';
  if (main < 10) return 'short';
  return main <= 30 ? 'medium' : 'long';
}

export function ratedAs(game: Game): Exclude<LibraryQuery['rated'], 'any'> {
  if (!game.myRating) return 'none';
  return game.myRating >= 8 ? 'high' : 'low';
}

export const protonTierOf = (game: Game): ProtonTier => reportOf(game)?.tier ?? 'unknown';

const wasPlayed = (game: Game) => game.playSecs > 0 || game.sessionCount > 0;

export function matchesQuery(game: Game, query: LibraryQuery, text = ''): boolean {
  if (!inLibraryShelf(game)) return false;
  // Hidden games are only ever shown by the Hidden view.
  if (Boolean(game.hidden) !== (query.filter === 'hidden')) return false;
  if (query.filter === 'favorites' && !game.favorite) return false;
  if (query.status && game.status !== query.status) return false;
  if (query.genre && !hasGenre(game, query.genre)) return false;
  if (query.played !== null && query.played !== wasPlayed(game)) return false;
  if (query.start !== 'any' && startOf(game) !== query.start) return false;
  if (query.length !== 'any' && lengthOf(game) !== query.length) return false;
  if (query.rated !== 'any' && ratedAs(game) !== query.rated) return false;
  if (query.proton !== 'any' && protonTierOf(game) !== query.proton) return false;
  return !text || game.title.toLowerCase().includes(text.trim().toLowerCase());
}

function comparator(sort: SortKey, order: readonly string[]): (a: Game, b: Game) => number {
  const byTitle = (a: Game, b: Game) => a.title.localeCompare(b.title);
  switch (sort) {
    case 'lastPlayed': return (a, b) => (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '') || byTitle(a, b);
    case 'playtime': return (a, b) => b.playSecs - a.playSecs || byTitle(a, b);
    case 'added': return (a, b) => b.addedAt.localeCompare(a.addedAt) || byTitle(a, b);
    case 'size': return (a, b) => b.sizeBytes - a.sizeBytes || byTitle(a, b);
    case 'rating': return (a, b) => (b.myRating ?? 0) - (a.myRating ?? 0) || byTitle(a, b);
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

/** Something a game can be narrowed by, with how many games each answer leaves. */
export type Facet = 'status' | 'start' | 'genre' | 'length' | 'rated' | 'proton' | 'played';

const ANSWERS: Record<Facet, (game: Game) => string[]> = {
  status: (game) => [game.status],
  start: (game) => [startOf(game)],
  genre: (game) => [...new Set((game.meta?.genres ?? []).map((name) => name.trim()).filter(Boolean))],
  length: (game) => [lengthOf(game)],
  rated: (game) => [ratedAs(game)],
  proton: (game) => [protonTierOf(game)],
  played: (game) => [wasPlayed(game) ? 'yes' : 'no'],
};

/**
 * How many games each answer would leave.
 *
 * A facet is counted as if it were open while the others stay as they are, so
 * the number beside an answer is what pressing it shows.
 */
export function facetCounts(games: readonly Game[], query: LibraryQuery, text = ''): Record<Facet, Map<string, number>> {
  const count = (facet: Facet) => {
    const counts = new Map<string, number>();
    const open = { ...query, [facet]: EVERYTHING[facet] };
    for (const game of games) {
      if (!matchesQuery(game, open, text)) continue;
      for (const answer of ANSWERS[facet](game)) counts.set(answer, (counts.get(answer) ?? 0) + 1);
    }
    return counts;
  };
  return { status: count('status'), start: count('start'), genre: count('genre'), length: count('length'), rated: count('rated'), proton: count('proton'), played: count('played') };
}

export type LibraryGroup = 'none' | 'status' | 'genre' | 'start' | 'length' | 'rated';

/** The shelf in named parts. A game stands in one part only, its first genre's. */
export function groupLibrary(games: readonly Game[], group: LibraryGroup): { name: string; games: Game[] }[] {
  if (group === 'none') return [{ name: '', games: [...games] }];
  const nameOf = (game: Game): string => {
    if (group === 'status') return statusLabel(game.status);
    if (group === 'start') return START_LABELS[startOf(game)];
    if (group === 'length') return LENGTH_LABELS[lengthOf(game)];
    if (group === 'rated') return RATED_LABELS[ratedAs(game)];
    return ANSWERS.genre(game)[0] ?? 'No genre';
  };
  const fixed = {
    status: STATUS_OPTIONS.map((option) => option.label),
    start: Object.values(START_LABELS),
    length: Object.values(LENGTH_LABELS),
    rated: Object.values(RATED_LABELS),
    genre: [] as string[],
  }[group];
  const parts = new Map<string, Game[]>(fixed.map((name) => [name, []]));
  for (const game of games) {
    const name = nameOf(game);
    const part = parts.get(name);
    if (part) part.push(game);
    else parts.set(name, [game]);
  }
  const named = [...parts].filter(([, part]) => part.length > 0).map(([name, part]) => ({ name, games: part }));
  return group === 'genre' ? named.sort((a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name)) : named;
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
