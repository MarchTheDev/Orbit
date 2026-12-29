import { useCallback, useEffect, useMemo, useState } from 'react';
import { countLogs, listAllLogs, listCurrentPlaythroughs, type CurrentPlaythrough } from '../services/native';
import type { Game, GameLog } from '../types';

const READ = 2000;

/** The playthrough on screen, as the game's own journal reports it. */
export interface OpenRun {
  gameId: string;
  id: string;
  name: string;
  /** Entries it has. */
  count: number;
  /** Playthroughs the game has. */
  runs: number;
}

export interface JournalCount {
  count: number;
  run: string | null;
}

/**
 * An entry from before playthroughs existed belongs to Main, or to the only
 * one there is. The game's own journal shows it by the same rule.
 */
function onRun(log: GameLog, run: CurrentPlaythrough): boolean {
  if (log.playthroughId) return log.playthroughId === run.id;
  return run.name === 'Main' || run.runs <= 1;
}

/** Every entry in one read, and how many each game has on its current playthrough. */
export function useJournal(games: Game[]) {
  const [logs, setLogs] = useState<GameLog[] | null>(null);
  const [total, setTotal] = useState(0);
  const [runs, setRuns] = useState<CurrentPlaythrough[]>([]);
  const [open, setOpen] = useState<OpenRun | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((current) => current + 1), []);

  useEffect(() => {
    let current = true;
    void Promise.all([listAllLogs(READ, 0), countLogs(), listCurrentPlaythroughs()])
      .then(([rows, count, on]) => {
        if (!current) return;
        setLogs(rows);
        setTotal(count);
        setRuns(on);
      })
      // The per-game journal still works on its own.
      .catch(() => current && setLogs([]));
    return () => {
      current = false;
    };
  }, [version]);
  useEffect(() => {
    window.addEventListener('orbit-journal-changed', refresh);
    return () => window.removeEventListener('orbit-journal-changed', refresh);
  }, [refresh]);

  const reportRun = useCallback((next: OpenRun) => {
    setOpen((now) => (now && (Object.keys(next) as (keyof OpenRun)[]).every((key) => now[key] === next[key]) ? now : next));
    // Kept for after the game is left, so its count stays on the run it is on.
    setRuns((rows) => [
      ...rows.filter((row) => row.gameId !== next.gameId),
      { gameId: next.gameId, id: next.id, name: next.name, runs: next.runs },
    ]);
  }, []);

  const runOf = useCallback(
    (id: string) => (open?.gameId === id ? open : runs.find((run) => run.gameId === id)) ?? null,
    [open, runs],
  );

  const counts = useMemo(() => {
    const byGame = new Map<string, GameLog[]>();
    for (const log of logs ?? []) byGame.set(log.gameId, [...(byGame.get(log.gameId) ?? []), log]);
    return new Map<string, JournalCount>(games.map((game) => {
      if (open?.gameId === game.id) return [game.id, { count: open.count, run: open.name }];
      const run = runs.find((candidate) => candidate.gameId === game.id);
      const rows = byGame.get(game.id) ?? [];
      return [game.id, { count: run ? rows.filter((log) => onRun(log, run)).length : rows.length, run: run?.name ?? null }];
    }));
  }, [games, logs, runs, open]);

  return { logs, total, counts, runOf, reportRun, refresh, version };
}
