import { useCallback, useEffect, useRef, useState } from 'react';
import type { Game, Settings } from '../types';
import { fetchHltb } from '../services/hltb';
import { fetchMetadata, needsMetadata } from '../services/metadata';

type Update = (id: string, patch: Partial<Game>, origin: 'auto') => void;

/** Details and completion times together. One failing never costs the other. */
async function lookUp(title: string, appId: number | undefined, want: { details: boolean; times: boolean }): Promise<Partial<Game>> {
  const [meta, hltb] = await Promise.all([
    want.details ? fetchMetadata(title, appId).catch(() => null) : null,
    want.times ? fetchHltb(title).catch(() => null) : null,
  ]);
  return { ...(meta && { meta }), ...(hltb && { hltb }) };
}

/** Looks games up in the background, and says how many are still being looked up. */
export function useMetadataLookup(ready: boolean, settings: Settings | null, games: Game[], updateGame: Update) {
  const [enriching, setEnriching] = useState(0);

  /**
   * Games whose details have already been asked for.
   *
   * Without this the sweep below would ask again every time the library
   * changed, which is constantly: every patch to a game re-runs the effect.
   */
  const asked = useRef(new Set<string>());

  /**
   * Fill in the gaps in the background.
   *
   * A game that was added before Orbit knew how to look anything up, or whose
   * lookup failed while offline, gets its description, artwork and completion
   * times here. One at a time with a pause between, because HowLongToBeat
   * rate-limits a burst of searches, and one source failing never stops the
   * other: details and times are both optional.
   */
  useEffect(() => {
    if (!ready || !settings || !settings.fetchMetadata || !settings.autoFetchMetadata) {
      setEnriching(0);
      return;
    }
    const missing = games
      .filter(
        (g) =>
          !asked.current.has(g.id) &&
          !g.planned &&
          // Field-level: a game is worth asking about when something is missing
          // or stale, not merely when nothing was ever edited. Locked fields are
          // kept by the merge, so correcting one no longer freezes the rest.
          (needsMetadata(g) || !g.hltb),
      )
      .slice(0, 6);
    if (missing.length === 0) {
      setEnriching(0);
      return;
    }

    let alive = true;
    void (async () => {
      setEnriching(missing.length);
      for (const game of missing) {
        asked.current.add(game.id);
        const wantDetails = needsMetadata(game);
        const wantTimes = !game.hltb;
        const appId = game.meta?.steamAppId ?? (game.launch.kind === 'steam' ? game.launch.appId : undefined);
        const patch = await lookUp(game.title, appId, { details: wantDetails, times: wantTimes });
        if (!alive) return;
        if (Object.keys(patch).length > 0) updateGame(game.id, patch, 'auto');
        setEnriching((n) => Math.max(0, n - 1));
        await new Promise((r) => setTimeout(r, 350));
      }
      if (alive) setEnriching(0);
    })();

    return () => {
      alive = false;
      // A changed or removed game invalidates this batch. Its requests may still
      // finish, but they no longer own the progress indicator.
      setEnriching(0);
    };
  }, [ready, settings, games, updateGame]);

  /**
   * Look up a game that was just added.
   *
   * What the player filled in themselves is kept field by field, because the
   * result is merged as an automatic one.
   */
  const lookUpAdded = useCallback(async (game: Game, fetch: boolean) => {
    asked.current.add(game.id);
    if (!fetch) return;
    const patch = await lookUp(game.title, game.meta?.steamAppId ?? undefined, { details: true, times: true });
    if (Object.keys(patch).length > 0) updateGame(game.id, patch, 'auto');
  }, [updateGame]);

  return { enriching, lookUpAdded };
}
