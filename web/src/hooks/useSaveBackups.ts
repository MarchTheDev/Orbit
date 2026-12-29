import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Game, Settings } from '../types';
import {
  backupSave,
  chosenClouds,
  cloudAccounts,
  cloudGameOf,
  cloudLabel,
  findSave,
  isNative,
  listSaves,
  restoreFromCloud,
  restoreSave,
  saveHintsOf,
  savePlaceOf,
  savesStatus,
  sendCloudAfterBackup,
  sendToClouds,
  trackCloud,
  type CloudAccount,
  type SaveBackup,
} from '../services/native';
import { say } from '../utils/toast';

type SetSettings = (patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => void;
const messageOf = (reason: unknown) => String(reason).replace(/^Error:\s*/, '');
const plural = (count: number) => `${count} ${count === 1 ? 'game' : 'games'}`;

/** Runs a job for each item, a few at a time, so the disk is not flooded. */
async function each<T>(items: T[], job: (item: T) => Promise<void>, alive: () => boolean = () => true) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
    while (next < items.length && alive()) await job(items[next++]);
  }));
}

/** Everything the Saves page knows and can do, away from how it is drawn. */
export function useSaveBackups(games: Game[], settings: Settings, setSettings: SetSettings) {
  const saves = settings.saves;
  const backupRoot = saves?.backupRoot;
  const dirs = saves?.dirs ?? {};
  const [root, setRoot] = useState('');
  const [copies, setCopies] = useState<Record<string, SaveBackup[]>>({});
  const [searched, setSearched] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState<'all' | 'cloud' | 'restore' | 'one' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const tried = useRef(new Set<string>());
  const latest = useRef({ games, settings });
  latest.current = { games, settings };
  const clouds = useMemo(() => cloudAccounts(saves), [saves]);

  const setDir = useCallback((id: string, dir: string) => {
    setSettings((current) => ({ saves: { ...current.saves, dirs: { ...current.saves?.dirs, [id]: dir } } }));
  }, [setSettings]);

  const readCopies = useCallback(async (game: Game) => {
    const found = await listSaves(game.id, game.title, savePlaceOf(game, latest.current.settings)).catch(() => []);
    setCopies((current) => ({ ...current, [game.id]: found }));
  }, []);

  useEffect(() => {
    if (!isNative()) return;
    let alive = true;
    void savesStatus(backupRoot).then((status) => alive && setRoot(status.root)).catch(() => undefined);
    void each(latest.current.games, readCopies, () => alive);
    return () => {
      alive = false;
    };
  }, [backupRoot, readCopies, games.length]);

  // Each game is looked for once. A folder the player named is never replaced.
  const ids = games.map((game) => game.id).join('\n');
  useEffect(() => {
    if (!isNative()) return;
    const pending = latest.current.games.filter((game) => !latest.current.settings.saves?.dirs?.[game.id]?.trim() && !tried.current.has(game.id));
    void each(pending, async (game) => {
      if (tried.current.has(game.id)) return;
      tried.current.add(game.id);
      const path = await findSave(game.title, saveHintsOf(game)).catch(() => null);
      setSearched((current) => new Set(current).add(game.id));
      if (!path) return;
      setSettings((current) => (current.saves?.dirs?.[game.id]?.trim()
        ? {}
        : { saves: { ...current.saves, dirs: { ...current.saves?.dirs, [game.id]: path } } }));
    });
  }, [ids, setSettings]);

  const copyHere = (game: Game) => backupSave(game.id, game.title, dirs[game.id] ?? null, saveHintsOf(game), savePlaceOf(game, settings));
  const cloudGames = (list: Game[]) => list.map((game) => cloudGameOf(game, dirs[game.id]));
  const withFolder = (list: Game[]) => list.filter((game) => dirs[game.id]?.trim());

  /** Runs one job at a time and says how it went. */
  const run = async (kind: NonNullable<typeof busy>, job: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(kind);
    setProblem(null);
    try {
      const done = await job();
      if (done) say(done);
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      setBusy(null);
    }
  };

  /** The clouds that take every backup. A cloud that refuses does not undo the copy here. */
  const passOn = async (list: Game[]) => {
    try {
      await sendCloudAfterBackup(saves, backupRoot, cloudGames(list));
    } catch (reason) {
      setProblem(`The copy is on this PC, but the cloud did not take it. ${messageOf(reason)}`);
    }
  };

  const backUp = (game: Game) => run('one', async () => {
    await copyHere(game);
    await readCopies(game);
    await passOn([game]);
    return `Backed up ${game.title}`;
  });

  const backUpAll = (list: Game[]) => run('all', async () => {
    const copied: Game[] = [];
    for (const game of list) {
      try {
        await copyHere(game);
        copied.push(game);
        await readCopies(game);
      } catch {
        // A game without a save folder is counted below, and the rest go on.
      }
    }
    if (copied.length === 0) return 'No save folders were found to copy.';
    await passOn(copied);
    const missed = list.length - copied.length;
    return `Backed up ${plural(copied.length)}.${missed > 0 ? ` ${missed} had no save folder.` : ''}`;
  });

  const send = (list: Game[], target: CloudAccount | 'chosen' | 'all') => run('cloud', async () => {
    const targets = target === 'all' ? clouds : target === 'chosen' ? chosenClouds(clouds) : [target];
    if (targets.length === 0) throw new Error('Tick a cloud first, under Clouds.');
    const ready = withFolder(list);
    if (ready.length === 0) throw new Error('No save folder was found yet.');
    return trackCloud('backup', async () => {
      for (const game of ready) {
        // The cloud copy is made from the save folder, so a failed copy here is no reason to stop.
        await copyHere(game).then(() => readCopies(game)).catch(() => undefined);
      }
      return sendToClouds(targets, 'all', backupRoot, cloudGames(ready));
    });
  });

  const restore = (game: Game) => run('one', async () => {
    await restoreSave(game.id, game.title, dirs[game.id] ?? null, saveHintsOf(game), savePlaceOf(game, settings));
    return `Restored ${game.title}`;
  });

  const restoreCloud = (cloud: CloudAccount, list: Game[]) => run('restore', async () => {
    const note = await trackCloud('restore', () => restoreFromCloud(cloud, backupRoot, cloudGames(list)));
    await each(list, readCopies);
    return note;
  });

  const find = (game: Game) => run('one', async () => {
    const found = await findSave(game.title, saveHintsOf(game));
    if (!found) throw new Error(`Orbit could not find a save folder for ${game.title}. You can choose it yourself.`);
    setDir(game.id, found);
    return `Found the save folder of ${game.title}`;
  });

  return {
    root, dirs, copies, clouds, busy, problem,
    searching: (id: string) => isNative() && !dirs[id]?.trim() && !searched.has(id),
    nameOf: (cloud: CloudAccount) => cloudLabel(cloud, clouds),
    withFolder, setDir, backUp, backUpAll, send, restore, restoreCloud, find,
  };
}

export type SaveBackups = ReturnType<typeof useSaveBackups>;
