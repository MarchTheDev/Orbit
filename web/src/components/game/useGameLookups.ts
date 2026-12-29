import { useState } from 'react';
import type { Game } from '../../types';
import { fetchHltb } from '../../services/hltb';
import { refreshGameMetadata } from '../../services/metadata';

/** One lookup the player asked for: whether it is running, and why it failed. */
function useLookup(run: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setBusy(true);
    setError(null);
    void run()
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setBusy(false));
  };
  return { busy, error, start };
}

/** The two things a game's page can look up again: its details and its length. */
export function useGameLookups(game: Game, onUpdate: (patch: Partial<Game>) => void) {
  const details = useLookup(async () => {
    const meta = await refreshGameMetadata(game, 'manual');
    if (meta) onUpdate({ meta });
  });
  const times = useLookup(async () => onUpdate({ hltb: await fetchHltb(game.title) }));
  return { details, times };
}
