import { useState, type ReactNode } from 'react';
import { PlanDialog, type PlanPick } from '../components/plan/PlanDialog';
import { fetchHltb } from '../services/hltb';
import { fetchFacts, fetchMetadata } from '../services/metadata';
import type { Game } from '../types';
import { enrichedMeta, patchMeta, plannedGame } from '../utils/planning';

/**
 * Putting a game on the list, from any page that offers it.
 *
 * `open` with a game shows that game's own catalogue page; with text it starts
 * a search. Whatever the panel did not load itself is looked up afterwards, so
 * adding never waits.
 */
export function usePlanning({
  games,
  onAdd,
  onUpdate,
  lookUp,
}: {
  games: Game[];
  onAdd: (game: Game) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  /** Whether Orbit may ask the store for facts. */
  lookUp: boolean;
}): { open: (start?: Game | string) => void; dialog: ReactNode } {
  const [start, setStart] = useState<Game | string | null>(null);
  const close = () => setStart(null);

  const add = (pick: PlanPick) => {
    const game = plannedGame(pick);
    if (!game) return;
    onAdd(game);
    close();
    void fillIn(game, pick);
  };

  const fillIn = async (game: Game, { appId, facts, hltb }: PlanPick) => {
    const wanted = game.meta?.name || game.title;
    const [found, store, times] = await Promise.all([
      lookUp && !game.meta ? fetchMetadata(wanted, appId).catch(() => null) : null,
      lookUp && appId && !facts ? fetchFacts(appId).catch(() => null) : null,
      hltb ? null : fetchHltb(wanted).catch(() => null),
    ]);
    if (!found && !store && !times) return;
    onUpdate(game.id, {
      ...(found || store
        ? {
            title: found?.name || store?.name || game.title,
            meta: patchMeta(game, {
              ...(store ? {
                summary: store.summary,
                genres: store.genres,
                developer: store.developer ?? '',
                releaseYear: store.releaseYear,
                releaseDate: store.releaseDate,
                comingSoon: store.comingSoon,
              } : {}),
              ...found,
              ...(store ? { releaseDate: store.releaseDate, comingSoon: store.comingSoon } : {}),
            }),
          }
        : {}),
      ...(times ? { hltb: times } : {}),
    });
  };

  const shown = typeof start === 'object' ? start : null;
  return {
    open: (next = '') => setStart(next),
    dialog: start === null ? null : (
      <PlanDialog
        games={games}
        initialQuery={shown?.title ?? String(start)}
        initialGame={shown ?? undefined}
        onAdd={add}
        onEnrichExisting={(id, details) => {
          const game = games.find((candidate) => candidate.id === id);
          if (game) onUpdate(id, { meta: enrichedMeta(game, details) });
        }}
        onClose={close}
      />
    ),
  };
}
