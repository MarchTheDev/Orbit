import type { Game } from '../types';
import { fmtMinutes } from './format';
import { inLibraryShelf } from './library';

/** The dial: a quarter of an hour to a whole evening, in steps of five. */
export const DIAL = { min: 15, max: 240, step: 5, start: 60 } as const;

export function clampMinutes(minutes: number): number {
  return Math.max(DIAL.min, Math.min(DIAL.max, Math.round(minutes / DIAL.step) * DIAL.step));
}

export interface TimeFit {
  game: Game;
  /** Why it fits, in the player's own numbers. */
  reason: string;
}

/** How long this player usually sits with a game, in minutes, or null before the first session. */
export function usualSitting(game: Game): number | null {
  const tracked = game.playSecs - game.manualPlaySecs;
  return game.sessionCount > 0 && tracked > 0 ? tracked / 60 / game.sessionCount : null;
}

/** Minutes left of the main story, or null when nobody knows how long it is. */
export function storyLeft(game: Game): number | null {
  const main = game.hltb?.main ?? 0;
  return main > 0 ? main * 60 - game.playSecs / 60 : null;
}

const about = (minutes: number) => (minutes >= 100 ? `${Math.round(minutes / 60)} h` : `${Math.max(5, Math.round(minutes / 5) * 5)} min`);

function judge(game: Game, minutes: number): { score: number; reason: string } | null {
  const left = storyLeft(game);
  const sitting = usualSitting(game);
  if (left !== null && left > 0 && left <= minutes && game.playSecs > 0) {
    return { score: 100 - left / minutes, reason: `You could finish it, about ${about(left)} left` };
  }
  if (sitting !== null) {
    if (sitting > minutes * 1.5) return null;
    return { score: 80 - (Math.abs(sitting - minutes) / minutes) * 40, reason: `You usually play about ${about(sitting)}` };
  }
  if (game.playSecs > 0) return { score: 35, reason: `${fmtMinutes(game.playSecs / 60)} played so far` };
  if (left === null) return { score: 20, reason: 'New to you' };
  if (left <= minutes) return { score: 70, reason: `New to you, done in one go` };
  // A long game deserves a first sitting long enough to get into it.
  if (minutes < 45) return null;
  return { score: 45 - Math.min(20, left / 60 / 5), reason: `New to you, done in ${Math.round(left / 60)} hours` };
}

/** Every game that suits this much time, best first. */
export function gamesForTime(games: readonly Game[], minutes: number): TimeFit[] {
  return games
    .filter((game) => inLibraryShelf(game) && !game.hidden && (game.status === 'playing' || game.status === 'backlog'))
    .map((game) => ({ game, fit: judge(game, minutes) }))
    .filter((entry): entry is { game: Game; fit: { score: number; reason: string } } => entry.fit !== null)
    .sort((a, b) => b.fit.score - a.fit.score || (b.game.lastPlayed ?? '').localeCompare(a.game.lastPlayed ?? '') || a.game.title.localeCompare(b.game.title))
    .map(({ game, fit }) => ({ game, reason: fit.reason }));
}
