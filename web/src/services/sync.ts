import { call } from './native';
import type { SyncExtras } from '../utils/syncExtras';

export type SyncPlace =
  | { kind: 'folder'; path: string }
  | { kind: 'cloud'; remote: string; own: boolean; folder: string; provider: string };

/** What goes along. Anything that is not there does. */
export type SyncPart = 'games' | 'sessions' | 'ratings' | 'journal' | 'lists' | 'saves' | 'settings';

export interface SyncSettings {
  place?: SyncPlace | null;
  /** The place was just chosen, so this PC meets the others afresh. */
  joining?: boolean;
  /** What the other PCs call this one. Empty is its own name. */
  name?: string;
  /** Sync on opening, after a game, and on coming back. On unless turned off. */
  auto?: boolean;
  parts?: Partial<Record<SyncPart, boolean>>;
}

export interface SyncedPc {
  id: string;
  name: string;
  os: string;
  syncedAt: number;
  here: boolean;
}

export interface SyncOutcome {
  devices: SyncedPc[];
  brought: { games: number; sessions: number; journal: number; changes: number };
  extras: SyncExtras;
}

export interface SavedGameRef {
  id: string;
  title: string;
  publisher: string | null;
  dir: string | null;
  installDir?: string | null;
  prefix?: string | null;
  steamAppId?: number | null;
}

export type SaveMove =
  | { kind: 'same' | 'sent' }
  | { kind: 'taken' | 'noFolder'; from: string }
  | { kind: 'both'; from: string; hereAt: number; thereAt: number }
  | { kind: 'failed'; reason: string };

export const partIsOn = (settings: SyncSettings | undefined, part: SyncPart) => settings?.parts?.[part] ?? part !== 'settings';

export function fetchSync(place: SyncPlace): Promise<void> {
  return call('sync_fetch', { place }, () => undefined);
}

export function syncLibrary(settings: SyncSettings, extras: SyncExtras): Promise<SyncOutcome> {
  const parts: SyncPart[] = ['games', 'sessions', 'ratings', 'journal', 'lists', 'settings'];
  const travels = Object.fromEntries(parts.map((part) => [part, partIsOn(settings, part)]));
  return call('sync_library', { place: settings.place, name: settings.name ?? '', travels, extras, joining: settings.joining === true }, () => ({
    devices: [
      { id: 'a', name: settings.name || 'Desktop', os: 'Windows', syncedAt: Date.now(), here: true },
      { id: 'b', name: 'Steam Deck', os: 'Linux', syncedAt: Date.now() - 20 * 3600_000, here: false },
    ],
    brought: { games: 0, sessions: 2, journal: 1, changes: 3 },
    extras: { settings: {}, views: {}, lists: {} },
  }));
}

/** Send this PC's part on and bring the saves in step. `keep` answers for both having new ones. */
export function finishSync(place: SyncPlace, games: SavedGameRef[], backupRoot: string | null, keep: 'here' | 'there' | null = null): Promise<[string, SaveMove][]> {
  return call('sync_finish', { place, games, backupRoot, keep }, () =>
    games.map((game, index): [string, SaveMove] => [
      game.id,
      index === 0 && !keep ? { kind: 'both', from: 'Steam Deck', hereAt: Date.now() - 3600_000, thereAt: Date.now() - 20 * 3600_000 } : { kind: 'same' },
    ]));
}

export function forgetPc(place: SyncPlace, device: string): Promise<void> {
  return call('sync_forget', { place, device }, () => undefined);
}
