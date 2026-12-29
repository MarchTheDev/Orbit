import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game, MetaData, Settings } from '../types';

import { deleteGame as removeFromDb, listGames, overlayTheme, saveGame, clearLibrary, writePlaythroughNotes } from '../services/native';
import { rememberedPlaythrough } from '../services/playthroughs';
import { loadSettings, normalizeSettings, saveSettings } from '../services/storage';
import { DEFAULT_SETTINGS } from '../data/sampleGames';
import { applyFont, applyGlass, applyTheme, nativePalette } from '../data/themes';
import { desktopOs } from '../utils/platform';
import { settleSynced } from '../utils/syncExtras';
import { inLibraryShelf } from '../utils/library';
import { mergeMetadata } from '../utils/metadataMerge';

/**
 * Fields a person fills in, as opposed to anything Orbit works out.
 *
 * A patch touching one of these marks the game as corrected by hand, which is
 * what stops the background lookups from overwriting it later.
 */
const PLAYER_FIELDS: (keyof Game)[] = ['meta', 'title', 'coverPath', 'hltb', 'notes'];

/** The shape `MetaData` always has, for a game that has no details yet. */
function baseMeta(meta: MetaData | undefined): MetaData {
  return {
    summary: '',
    genres: [],
    developer: '',
    releaseYear: null,
    rating: null,
    ...meta,
  };
}

/**
 * The library, kept in step with the database.
 *
 * Every change is written straight through, so there is no save button and no
 * way for the file to fall behind what is on screen.
 */
export function useLibrary() {
  const [games, setGames] = useState<Game[]>([]);
  const [settings, setSettingsState] = useState<Settings | null>(null);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [startupAttempt, setStartupAttempt] = useState(0);
  /** The write queue, so two quick edits cannot race each other. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /**
   * The games as they are right now.
   *
   * Changes are worked out from this rather than inside `setGames`, because a
   * state updater must stay free of side effects: React may run it twice, and a
   * write to the database should happen once.
   */
  const gamesRef = useRef<Game[]>([]);

  useEffect(() => {
    let alive = true;
    setStartupError(null);
    void (async () => {
      try {
        const [loaded, savedSettings] = await Promise.all([listGames(), loadSettings()]);
        if (!alive) return;
        let loadedSettings: Settings = savedSettings.theme === 'aurora'
          ? { ...savedSettings, theme: 'rubellite' }
          : savedSettings;
        if (loadedSettings.syncMembershipSeeded !== true) {
          // Older builds derived list membership from the sync booleans, so
          // disabling sync made existing rows disappear. Snapshot the legacy
          // Journal once (also restores rows lost by that old behaviour), then
          // let the sync controls affect only future additions.
          const journal = new Set(loadedSettings.journalOn ?? []);
          const backlog = new Set(loadedSettings.backlogOn ?? []);
          for (const game of loaded) {
            if (!inLibraryShelf(game) || game.planned) continue;
            if (!loadedSettings.journalOff?.includes(game.id)) journal.add(game.id);
            if (loadedSettings.syncBacklog === true && !loadedSettings.backlogOff?.includes(game.id)) backlog.add(game.id);
          }
          loadedSettings = {
            ...loadedSettings,
            journalOn: [...journal],
            backlogOn: [...backlog],
            syncMembershipSeeded: true,
          };
          void saveSettings(loadedSettings);
        } else if (loadedSettings !== savedSettings) {
          void saveSettings(loadedSettings);
        }
        gamesRef.current = loaded;
        setGames(loaded);
        setSettingsState(loadedSettings);
        applyTheme(loadedSettings.theme, loadedSettings.customThemes ?? []);
        applyGlass(loadedSettings.glass !== false);
        applyFont(loadedSettings.fontFamily ?? 'system');
        // The native cards are drawn outside the page, so they get the same
        // colours the theme just put on the page.
        if (desktopOs() !== 'linux') void overlayTheme(nativePalette(loadedSettings.theme, loadedSettings.customThemes ?? []));
        setReady(true);
      } catch (error) {
        if (!alive) return;
        setStartupError(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      alive = false;
    };
  }, [startupAttempt]);

  const retryStartup = useCallback(() => {
    setStartupError(null);
    setStartupAttempt((attempt) => attempt + 1);
  }, []);

  /**
   * Changes asked for while the database is being changed from outside.
   *
   * A save writes a whole game, so one worked out from the games on screen a
   * moment ago would put back what a sync had just brought. These wait the few
   * milliseconds it takes, and are then worked out from the new ones.
   */
  const waiting = useRef<(() => void)[] | null>(null);
  const later = (change: () => void): boolean => {
    waiting.current?.push(change);
    return waiting.current !== null;
  };

  /** Let something else write the library, with nothing of ours in between. */
  const standAside = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const done = queue.current.then(async () => {
      waiting.current = [];
      try {
        const result = await work();
        gamesRef.current = await listGames();
        setGames(gamesRef.current);
        return result;
      } finally {
        const changes = waiting.current ?? [];
        waiting.current = null;
        for (const change of changes) change();
      }
    });
    queue.current = done.catch(() => undefined);
    return done;
  }, []);

  const reload = useCallback(async () => {
    const loaded = await listGames();
    gamesRef.current = loaded;
    setGames(loaded);
  }, []);

  const save = useCallback((game: Game) => {
    // Serialised, so the last write for a game always wins.
    queue.current = queue.current.then(() => saveGame(game)).catch(console.error);
  }, []);

  /**
   * Change a game.
   *
   * `origin` says who is asking: a person, one of the background lookups, or
   * Orbit keeping a note of its own, which is `quiet` and corrects nothing.
   * A lookup never overrules a correction somebody made by hand, which is what
   * keeps an edited title, cover or set of times from being quietly replaced
   * minutes later by a search that used the old file name.
   */
  const updateGame = useCallback(
    (id: string, patch: Partial<Game> | ((g: Game) => Partial<Game>), origin: 'player' | 'auto' | 'quiet' = 'player') => {
      if (later(() => updateGame(id, patch, origin))) return;
      const current = gamesRef.current;
      const target = current.find((g) => g.id === id);
      if (!target) return;
      const next = typeof patch === 'function' ? patch(target) : patch;
      // A background lookup merges per field: it fills gaps and fixes known-bad
      // wide covers, but never replaces a field the player locked. The old
      // all-or-nothing `edited` gate froze whole records after one correction.
      const safeNext = origin === 'auto' && next.meta
        ? { ...next, meta: mergeMetadata(target.meta, next.meta, { mode: 'auto' }) }
        : next;
      const updated = { ...target, ...safeNext };
      // Pointing Orbit at a program is what turns a plan into a game: it stops
      // being something written down and becomes something it can start.
      const launchTarget = next.launch as { kind?: string } | undefined;
      const pointsAtAProgram =
        Boolean(next.exePath) ||
        Boolean(next.installDir) ||
        launchTarget?.kind === 'executable' ||
        launchTarget?.kind === 'steam';
      if (pointsAtAProgram) updated.planned = false;
      // Anything typed in by hand is remembered with the game, so the record
      // survives a restart and the lookups know to keep their hands off it.
      if (origin === 'player' && PLAYER_FIELDS.some((key) => key in next)) {
        updated.meta = { ...baseMeta(updated.meta), ...updated.meta, edited: true };
      }
      gamesRef.current = current.map((g) => (g.id === id ? updated : g));
      setGames(gamesRef.current);
      save(updated);
      // Notes belong to the run that was open when they were typed. The id is
      // captured now, so a switch that happens while this save is queued cannot
      // move the words onto the other run.
      if (typeof next.notes === 'string') {
        const notes = next.notes;
        const playthroughId = rememberedPlaythrough(id);
        queue.current = queue.current
          .then(() => writePlaythroughNotes(id, notes, playthroughId))
          .catch(console.error);
      }
    },
    [save],
  );

  /** Sync controls are for new Library entries only; existing membership is durable. */
  const syncNewEntries = useCallback((incoming: Game[]) => {
    if (!settings) return;
    const ids = incoming.filter((game) => !game.planned && inLibraryShelf(game)).map((game) => game.id);
    if (ids.length === 0) return;
    const next: Settings = { ...settings };
    let changed = false;
    if (next.syncJournal !== false) {
      const journal = new Set(next.journalOn ?? []);
      for (const id of ids) journal.add(id);
      if (journal.size !== (next.journalOn ?? []).length) {
        next.journalOn = [...journal];
        changed = true;
      }
    }
    if (next.syncBacklog === true) {
      const backlog = new Set(next.backlogOn ?? []);
      for (const id of ids) backlog.add(id);
      if (backlog.size !== (next.backlogOn ?? []).length) {
        next.backlogOn = [...backlog];
        changed = true;
      }
    }
    if (changed) {
      setSettingsState(next);
      queue.current = queue.current.then(() => saveSettings(next)).catch(console.error);
    }
  }, [settings]);

  /**
   * Put games in the library. One that a sync brought and that could not start
   * here yet is given its program instead of being listed twice.
   */
  const addGames = useCallback(
    (incoming: Game[]) => {
      if (later(() => addGames(incoming))) return;
      const { fresh, found } = settleSynced(gamesRef.current, incoming);
      for (const { id, patch } of found) updateGame(id, patch, 'quiet');
      if (fresh.length === 0) return;
      for (const game of fresh) save(game);
      syncNewEntries(fresh);
      gamesRef.current = [...gamesRef.current, ...fresh];
      setGames(gamesRef.current);
    },
    [save, syncNewEntries, updateGame],
  );
  /** Put one game in, and say which id it is kept under. */
  const addGame = useCallback((game: Game): string => {
    const known = settleSynced(gamesRef.current, [game]).found[0]?.id;
    addGames([game]);
    return known ?? game.id;
  }, [addGames]);

  /**
   * The overlay already wrote these notes. Keep them on the game in memory so a
   * later save does not put the old text back, but do not write them again.
   */
  const adoptNotes = useCallback((id: string, notes: string) => {
    const current = gamesRef.current;
    if (!current.some((game) => game.id === id)) return;
    gamesRef.current = current.map((game) => (game.id === id ? { ...game, notes } : game));
    setGames(gamesRef.current);
  }, []);

  const removeGame = useCallback((id: string) => {
    if (later(() => removeGame(id))) return;
    queue.current = queue.current.then(() => removeFromDb(id)).catch(console.error);
    gamesRef.current = gamesRef.current.filter((g) => g.id !== id);
    setGames(gamesRef.current);
  }, []);

  const setSettings = useCallback((patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => {
    setSettingsState((current) => {
      if (!current) return current;
      const resolved = typeof patch === 'function' ? patch(current) : patch;
      const next = { ...current, ...resolved };
      if (resolved.theme) {
        applyTheme(resolved.theme, next.customThemes ?? []);
        if (desktopOs() !== 'linux') void overlayTheme(nativePalette(resolved.theme, next.customThemes ?? []));
      }
      if (resolved.fontFamily) applyFont(resolved.fontFamily);
      if (resolved.glass !== undefined) applyGlass(resolved.glass !== false);
      queue.current = queue.current.then(() => saveSettings(next)).catch(console.error);
      return next;
    });
  }, []);

  /** Replace the complete settings snapshot, filling fields added since it was made. */
  const replaceSettings = useCallback((incoming: Partial<Settings>) => {
    setSettingsState((current) => {
      if (!current) return current;
      // Where this PC syncs, and what it is called there, are its own.
      let next = normalizeSettings(incoming);
      next.sync = current.sync;
      if (next.syncMembershipSeeded !== true) {
        const journal = new Set(next.journalOn ?? []);
        const backlog = new Set(next.backlogOn ?? []);
        for (const game of gamesRef.current) {
          if (!inLibraryShelf(game) || game.planned) continue;
          if (!next.journalOff?.includes(game.id)) journal.add(game.id);
          if (next.syncBacklog === true && !next.backlogOff?.includes(game.id)) backlog.add(game.id);
        }
        next = { ...next, journalOn: [...journal], backlogOn: [...backlog], syncMembershipSeeded: true };
      }
      applyTheme(next.theme, next.customThemes ?? []);
      if (desktopOs() !== 'linux') void overlayTheme(nativePalette(next.theme, next.customThemes ?? []));
      applyFont(next.fontFamily ?? 'system');
      applyGlass(next.glass !== false);
      queue.current = queue.current.then(() => saveSettings(next)).catch(console.error);
      return next;
    });
  }, []);

  /**
   * Put the whole install back to how it looked on first run.
   *
   * The work joins the same queue as every other write, so a setting saved a
   * moment earlier is never overtaken by the reset, and the reload waits until
   * the database has actually been written.
   */
  /**
   * Wait for every change made so far to reach the database.
   *
   * Writes are queued so the last one for a game wins, which means the state on
   * screen is briefly ahead of the state on disk. Starting a session reads the
   * launch target from disk, so a launch right after changing that target has to
   * wait for the change to land: otherwise "Timer only", pressed and followed by
   * Play, still starts the game the old setting pointed at.
   */
  const flush = useCallback(() => queue.current, []);

  const resetEverything = useCallback(() => {
    queue.current = queue.current
      .then(() => clearLibrary())
      .then(() => saveSettings(DEFAULT_SETTINGS))
      .then(() => {
        applyTheme(DEFAULT_SETTINGS.theme);
        applyGlass(true);
        applyFont(DEFAULT_SETTINGS.fontFamily ?? 'system');
        location.reload();
      })
      .catch(console.error);
  }, []);

  return { games, settings, setSettings, replaceSettings, updateGame, adoptNotes, addGame, addGames, removeGame, reload, standAside, flush, resetEverything, ready, startupError, retryStartup };
}

export type Library = ReturnType<typeof useLibrary>;