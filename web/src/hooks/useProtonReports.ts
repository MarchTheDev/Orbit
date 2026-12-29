import { useEffect, useRef } from 'react';
import type { Game, Settings } from '../types';
import { protonReport } from '../services/native';
import { inLibraryShelf } from '../utils/library';
import { baseMeta } from '../utils/metadataMerge';
import { desktopOs } from '../utils/platform';
import { reportIsStale } from '../utils/protonDb';
import { storeAppId } from '../utils/steam';

/** Steam's store page is asked as well, and it turns away anybody in a hurry. */
const PAUSE = 1600;

type Update = (id: string, patch: (game: Game) => Partial<Game>, origin: 'quiet') => void;

/**
 * On Linux, asks ProtonDB about the library in the background, one game at a
 * time. An answer is kept with the game for a month.
 */
export function useProtonReports(ready: boolean, settings: Settings | null, games: Game[], update: Update) {
  const latest = useRef(games);
  latest.current = games;
  const asked = useRef(new Set<number>());
  const wanted = ready
    && desktopOs() === 'linux'
    && settings?.autoFetchMetadata === true
    && settings.metadataSources?.some((source) => source.id === 'protondb' && source.enabled) === true;
  /** Asking again only when a game may have been added, not on every tick. */
  const count = games.length;

  useEffect(() => {
    if (!wanted) return;
    let timer = 0;
    let alive = true;
    const next = async () => {
      const game = latest.current.find((candidate) => {
        const appId = storeAppId(candidate);
        return appId !== null && !asked.current.has(appId) && inLibraryShelf(candidate) && reportIsStale(candidate);
      });
      const appId = game && storeAppId(game);
      if (!game || !appId) return;
      asked.current.add(appId);
      const report = await protonReport(appId).catch(() => null);
      if (report) update(game.id, (current) => ({ meta: { ...baseMeta(current.meta), proton: { ...report, at: new Date().toISOString() } } }), 'quiet');
      if (alive) timer = window.setTimeout(() => void next(), PAUSE);
    };
    timer = window.setTimeout(() => void next(), PAUSE);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [wanted, count, update]);
}
