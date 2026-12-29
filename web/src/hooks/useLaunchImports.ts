import { useEffect, useRef } from 'react';
import type { Game, LauncherGame, Settings } from '../types';
import { gameFromSteam } from '../components/imports/SteamImport';
import { fetchMetadata } from '../services/metadata';
import { isNative, launcherGames, steamLibrary } from '../services/native';
import { gameFromLauncher, newLauncherGames } from '../utils/launcherGame';
import { announce as toast } from '../utils/toast';

/** The library checks the player asked to have made when Orbit starts. */
export function useLaunchImports({
  ready,
  settings,
  games,
  addGames,
  updateGame,
}: {
  ready: boolean;
  settings: Settings | null;
  games: Game[];
  addGames: (games: Game[]) => void;
  updateGame: (id: string, patch: Partial<Game>, origin: 'auto') => void;
}) {
  /**
   * Bring in Steam games that are installed but missing, at launch.
   *
   * Off unless the player turns it on, and even then it only ever adds: nothing
   * already in the library is touched, and a game the player removed from Orbit
   * while it is still installed on Steam comes back, which is the whole point of
   * the switch. Runs once per launch, after the library has been read.
   */
  const steamChecked = useRef(false);
  useEffect(() => {
    if (!ready || !settings?.steamOnLaunch || steamChecked.current) return;
    steamChecked.current = true;
    void (async () => {
      const found = await steamLibrary(settings.steamPath ? [settings.steamPath] : undefined).catch(() => []);
      if (found.length === 0) return;
      const byId = new Set(games.filter((g) => g.meta?.steamAppId).map((g) => g.meta!.steamAppId));
      const byTitle = new Set(games.map((g) => g.title.trim().toLowerCase()));
      const fresh = found.filter((s) => !byId.has(s.appId) && !byTitle.has(s.name.trim().toLowerCase()));
      if (fresh.length === 0) return;
      // These come off the Steam library itself, so they are games on this PC
      // and belong on the shelf. `map` would hand the index in as the second
      // argument, which is the flag that says "planned", so it is spelled out.
      const added: Game[] = fresh.map((g) => gameFromSteam(g));
      addGames(added);
      toast({ text: `${added.length} Steam ${added.length === 1 ? 'game' : 'games'} added` });
      for (const g of added) {
        const meta = await fetchMetadata(g.title, g.meta?.steamAppId ?? undefined).catch(() => null);
        if (meta) updateGame(g.id, { meta, title: meta.name || g.title }, 'auto');
      }
    })();
  }, [ready, settings?.steamOnLaunch, games, addGames, updateGame]);

  /** Rescan only the non-Steam libraries the player enabled, once per launch. */
  const otherLaunchersChecked = useRef(false);
  useEffect(() => {
    if (!ready || !settings || otherLaunchersChecked.current) return;
    otherLaunchersChecked.current = true;
    const enabled = settings.launcherScanOnLaunch ?? [];
    if (!isNative() || enabled.length === 0) return;

    void (async () => {
      const found: LauncherGame[] = [];
      // Keep the local checks sequential: launchers are just read-only records,
      // and there is no need to start several scans at once.
      for (const launcher of enabled) {
        found.push(...(await launcherGames(launcher).catch(() => [])));
      }
      const fresh = newLauncherGames(found, games);
      if (fresh.length === 0) return;
      const added = fresh.map(gameFromLauncher);
      addGames(added);
      toast({ text: `${added.length} ${added.length === 1 ? 'game' : 'games'} added from your launcher libraries` });
    })().catch(() => undefined);
  }, [ready]);
}
