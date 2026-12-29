import type { Game, LibraryView, Settings, Theme } from '../types';

/** The part of a sync the settings hold, as the desktop side carries it. */
export interface SyncExtras {
  settings: Record<string, unknown>;
  views: Record<string, unknown>;
  /** Game id, then the list, then whether it was put on or taken off. */
  lists: Record<string, Record<string, string>>;
}

const PLAIN = ['theme', 'fontFamily'] as const;
const LOOK = 'look:';
const LISTS = [
  { name: 'backlog', on: 'backlogOn', off: 'backlogOff' },
  { name: 'journal', on: 'journalOn', off: 'journalOff' },
] as const;

/** What this PC has to tell the others. */
export function collectExtras(settings: Settings, games: readonly Game[]): SyncExtras {
  const extras: SyncExtras = { settings: {}, views: {}, lists: {} };
  for (const key of PLAIN) if (settings[key]) extras.settings[key] = settings[key];
  for (const theme of settings.customThemes ?? []) extras.settings[`${LOOK}${theme.id}`] = theme;
  for (const view of settings.libraryViews ?? []) extras.views[view.id] = view;
  const here = new Set(games.map((game) => game.id));
  for (const { name, on, off } of LISTS) {
    for (const [ids, state] of [[settings[on], 'on'], [settings[off], 'off']] as const) {
      for (const id of ids ?? []) if (here.has(id)) (extras.lists[id] ??= {})[name] = state;
    }
  }
  return extras;
}

/** Replace, add or remove one of a list, by its id. */
function withOne<T extends { id: string }>(list: readonly T[], id: string, value: unknown): T[] {
  if (!value || typeof value !== 'object') return list.filter((item) => item.id !== id);
  const next = { ...(value as T), id };
  return list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? next : item)) : [...list, next];
}

/** The settings that change because of what the others told. */
export function applyExtras(settings: Settings, extras: SyncExtras): Partial<Settings> {
  const patch: Partial<Settings> = {};
  for (const key of PLAIN) {
    const value = extras.settings[key];
    if (typeof value === 'string') Object.assign(patch, { [key]: value });
  }
  for (const [key, value] of Object.entries(extras.settings)) {
    if (key.startsWith(LOOK)) patch.customThemes = withOne<Theme>(patch.customThemes ?? settings.customThemes ?? [], key.slice(LOOK.length), value);
  }
  for (const [id, value] of Object.entries(extras.views)) {
    patch.libraryViews = withOne<LibraryView>(patch.libraryViews ?? settings.libraryViews ?? [], id, value);
  }
  for (const { name, on, off } of LISTS) {
    const told = Object.entries(extras.lists).filter(([, lists]) => name in lists);
    if (told.length === 0) continue;
    const ids = new Set(told.map(([id]) => id));
    const rest = (list: readonly string[] | undefined) => (list ?? []).filter((id) => !ids.has(id));
    const of = (state: string) => told.filter(([, lists]) => lists[name] === state).map(([id]) => id);
    patch[on] = [...rest(settings[on]), ...of('on')];
    patch[off] = [...rest(settings[off]), ...of('off')];
  }
  return patch;
}

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Whether a game came from another PC and has nothing to start it here. */
export const waitsForProgram = (game: Game) => game.id.startsWith('synced-') && game.launch.kind === 'none' && !game.planned;

/**
 * Tell games that are new from ones another PC already told us about.
 *
 * What came over has the hours and the notes; what is being added has the
 * program. Together they are one game.
 */
export function settleSynced(have: readonly Game[], incoming: readonly Game[]): { fresh: Game[]; found: { id: string; patch: Partial<Game> }[] } {
  const waiting = new Map(have.filter(waitsForProgram).map((game) => [plain(game.title), game]));
  const fresh: Game[] = [];
  const found: { id: string; patch: Partial<Game> }[] = [];
  for (const game of incoming) {
    const match = waiting.get(plain(game.title));
    if (!match || game.planned || game.launch.kind === 'none') {
      fresh.push(game);
      continue;
    }
    waiting.delete(plain(game.title));
    const { launch, exePath, installDir, drive, sizeBytes, sizeGb, companions } = game;
    found.push({ id: match.id, patch: { launch, exePath, installDir, drive, sizeBytes, sizeGb, companions, coverPath: match.coverPath ?? game.coverPath } });
  }
  return { fresh, found };
}
