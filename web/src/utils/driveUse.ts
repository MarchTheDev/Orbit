import type { Game } from '../types';
import type { DriveInfo } from '../services/native';

/** One drive, or the games whose drive Orbit does not know. */
export interface DriveUse {
  key: string;
  /** Missing when the drive is unplugged or was never recorded. */
  info?: DriveInfo;
  /** Biggest first. */
  games: Game[];
  /** Bytes taken by the games Orbit knows. */
  gameBytes: number;
  /** Bytes taken by everything else. */
  otherBytes: number;
}

const UNKNOWN = '';
const slashed = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/**
 * The drive a game sits on.
 *
 * The longest root that holds the folder wins, because on Linux every mount is
 * also inside `/`. The letter saved with the game is the answer for a drive
 * that is not plugged in.
 */
export function driveHolding(game: Game, drives: DriveInfo[]): string {
  if (game.installDir) {
    const folder = `${slashed(game.installDir)}/`;
    let best: DriveInfo | undefined;
    for (const drive of drives) {
      if (!folder.startsWith(`${slashed(drive.root)}/`)) continue;
      if (!best || drive.root.length > best.root.length) best = drive;
    }
    if (best) return best.drive;
    if (/^[a-z]:/i.test(game.installDir)) return game.installDir.slice(0, 2).toUpperCase();
  }
  return game.drive ? game.drive.toUpperCase() : UNKNOWN;
}

/** Every drive with games on it, the one closest to full first. */
export function driveUse(games: Game[], drives: DriveInfo[]): DriveUse[] {
  const held = new Map<string, Game[]>();
  for (const game of games) {
    const key = driveHolding(game, drives);
    const list = held.get(key);
    if (list) list.push(game);
    else held.set(key, [game]);
  }
  return [...held.entries()]
    .map(([key, list]) => {
      const info = drives.find((drive) => drive.drive.toUpperCase() === key.toUpperCase());
      const gameBytes = list.reduce((sum, game) => sum + (game.sizeBytes || 0), 0);
      return {
        key,
        info,
        games: list.sort((a, b) => b.sizeBytes - a.sizeBytes || a.title.localeCompare(b.title)),
        gameBytes,
        otherBytes: info ? Math.max(0, info.total - info.free - gameBytes) : 0,
      };
    })
    .sort((a, b) => (a.info?.free ?? Infinity) - (b.info?.free ?? Infinity) || a.key.localeCompare(b.key));
}

/** The games wide enough to draw as their own block, and what the rest add up to. */
export function driveBlocks(use: DriveUse, most = 12): { shown: Game[]; restCount: number; restBytes: number } {
  const total = use.info?.total ?? use.gameBytes;
  const shown = use.games.filter((game) => game.sizeBytes > total * 0.012).slice(0, most);
  const rest = use.games.slice(shown.length).filter((game) => game.sizeBytes > 0);
  return { shown, restCount: rest.length, restBytes: rest.reduce((sum, game) => sum + game.sizeBytes, 0) };
}
