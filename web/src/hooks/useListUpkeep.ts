import { useEffect, useRef } from 'react';
import { fetchFacts } from '../services/metadata';
import type { Game } from '../types';
import { inLibraryShelf } from '../utils/library';
import { patchMeta } from '../utils/planning';

const AT_ONCE = 6;
const plain = (title: string) => title.toLowerCase().replace(/[^a-z0-9]/g, '');

const sameGame = (wish: Game, owned: Game) =>
  Boolean(wish.meta?.steamAppId && owned.meta?.steamAppId === wish.meta.steamAppId) || plain(owned.title) === plain(wish.title);

/** Keeps the list of games to play honest while a page showing it is open. */
export function useListUpkeep({
  games,
  listed,
  lookUp,
  onUpdate,
  onOwned,
}: {
  /** Every game Orbit knows. */
  games: Game[];
  /** The ones on the Backlog, planned games included. */
  listed: Game[];
  lookUp: boolean;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  /** A planned game turned out to be in the library already. */
  onOwned: (wish: Game, owned: Game) => void;
}) {
  const asked = useRef(new Set<string>());
  const settled = useRef(new Set<string>());

  // Ask the store once for the release date of a game that has none.
  useEffect(() => {
    if (!lookUp) return;
    const missing = listed.filter(
      ({ id, meta }) => meta?.steamAppId && meta.releaseDate === undefined && meta.comingSoon === undefined && !asked.current.has(id),
    );
    for (const game of missing.slice(0, AT_ONCE)) {
      asked.current.add(game.id);
      void fetchFacts(game.meta!.steamAppId!)
        .then(({ releaseDate, comingSoon }) => {
          if (releaseDate || comingSoon) onUpdate(game.id, { meta: patchMeta(game, { releaseDate, comingSoon }) });
        })
        .catch(() => undefined);
    }
  }, [listed, lookUp, onUpdate]);

  // A planned game that is now in the library is the same game twice.
  useEffect(() => {
    for (const wish of games) {
      if (!wish.planned || settled.current.has(wish.id)) continue;
      const owned = games.find((game) => !game.planned && inLibraryShelf(game) && sameGame(wish, game));
      if (!owned) continue;
      settled.current.add(wish.id);
      onOwned(wish, owned);
    }
  }, [games, onOwned]);
}
