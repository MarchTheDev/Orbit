import type { Game } from '../types';
import { inLibraryShelf } from './library';
import { storyLeft } from './timeFit';
import { fmtMinutes } from './format';

/** How many games the row on the first screen holds. The rest are in All games. */
export const TV_ROW = 24;
const TV_RESULTS = 12;

export type TvOrder = 'recent' | 'az';

/** What TV mode may show: games in the library that are not hidden. */
export function playableGames(games: readonly Game[]): Game[] {
  return games.filter((game) => inLibraryShelf(game) && !game.hidden);
}

/** Last played first, then newest; or by name. */
export function orderedForTv(games: readonly Game[], order: TvOrder): Game[] {
  const byName = (a: Game, b: Game) => a.title.localeCompare(b.title);
  if (order === 'az') return playableGames(games).sort(byName);
  return playableGames(games).sort((a, b) =>
    (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '')
    || (b.addedAt ?? '').localeCompare(a.addedAt ?? '')
    || byName(a, b));
}

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Games by name. A title that starts with what was typed comes first. */
export function searchTv(games: readonly Game[], text: string): Game[] {
  const wanted = plain(text);
  if (!wanted) return games.slice(0, TV_RESULTS);
  const rank = (game: Game) => {
    const title = plain(game.title);
    if (title.startsWith(wanted)) return 0;
    if (title.includes(` ${wanted}`)) return 1;
    return title.includes(wanted) ? 2 : 3;
  };
  return games
    .map((game) => ({ game, at: rank(game) }))
    .filter(({ at }) => at < 3)
    .sort((a, b) => a.at - b.at)
    .slice(0, TV_RESULTS)
    .map(({ game }) => game);
}

/** Whole hours once there are a few: minutes are noise across a room. */
const roughly = (minutes: number) => (minutes >= 120 ? `${Math.round(minutes / 60)} h` : fmtMinutes(minutes));

/** One line under the title: time played, and what the story still needs. */
export function tvLine(game: Game): string {
  const main = game.hltb?.main ?? 0;
  if (game.playSecs <= 0) return main > 0 ? `Not started, ${main} h story` : 'Not started';
  const played = `${roughly(game.playSecs / 60)} played`;
  const left = storyLeft(game);
  return left && left > 0 ? `${played}, about ${roughly(left)} left` : played;
}
