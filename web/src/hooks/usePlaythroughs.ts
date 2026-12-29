import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addPlaythrough, deletePlaythrough, listGameLogs, listPlaythroughs, renamePlaythrough, setCurrentPlaythrough,
} from '../services/native';
import { rememberPlaythrough } from '../services/playthroughs';
import type { GameLog, Playthrough } from '../types';
import { say } from '../utils/toast';
import type { OpenRun } from './useJournal';

/** What went wrong, in the words it was said in. */
const tell = (reason: unknown) => say(reason instanceof Error ? reason.message : String(reason), 'error');

/**
 * One game's playthroughs and what was written on the current one.
 *
 * Switching shows the other playthrough at once from what is already read, and
 * only the latest read may change the page: an older one finishing last used to
 * put the previous playthrough's entries back.
 */
export function usePlaythroughs({
  gameId,
  onRun,
  onNotes,
}: {
  gameId: string;
  /** Told which playthrough is on screen and how many entries it has. */
  onRun?: (run: OpenRun) => void;
  /** Told the notes of a playthrough that has just been switched to. */
  onNotes?: (notes: string) => void;
}) {
  const [runs, setRuns] = useState<Playthrough[]>([]);
  const [logs, setLogs] = useState<GameLog[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reads = useRef(0);
  const chosen = useRef<string | null>(null);

  const pick = useCallback((id: string) => {
    chosen.current = id;
    rememberPlaythrough(gameId, id);
    setCurrentId(id);
  }, [gameId]);

  const load = useCallback(async () => {
    const read = ++reads.current;
    try {
      const [list, rows] = await Promise.all([listPlaythroughs(gameId), listGameLogs(gameId)]);
      if (read !== reads.current) return;
      setRuns(list);
      setLogs(rows);
      const current = list.find((run) => run.id === chosen.current) ?? list.find((run) => run.current) ?? list[0];
      if (current) pick(current.id);
    } catch (reason) {
      if (read === reads.current) tell(reason);
    }
  }, [gameId, pick]);

  useEffect(() => {
    const again = () => void load();
    again();
    window.addEventListener('orbit-imported', again);
    window.addEventListener('orbit-journal-changed', again);
    return () => {
      reads.current += 1;
      window.removeEventListener('orbit-imported', again);
      window.removeEventListener('orbit-journal-changed', again);
    };
  }, [load]);

  const current = runs.find((run) => run.id === currentId) ?? null;
  const rows = useMemo(() => {
    if (!current) return logs;
    // Entries from before playthroughs existed belong to Main, or the only one.
    const old = current.name === 'Main' || runs.length <= 1;
    return logs.filter((log) => (log.playthroughId ? log.playthroughId === current.id : old));
  }, [logs, current, runs.length]);
  useEffect(() => {
    if (current) onRun?.({ gameId, id: current.id, name: current.name, count: rows.length, runs: runs.length });
  }, [gameId, current, rows.length, runs.length, onRun]);

  /** Do something that ends on a playthrough, then show that one. */
  const land = async (work: () => Promise<Playthrough>) => {
    reads.current += 1;
    setBusy(true);
    try {
      const run = await work();
      pick(run.id);
      onNotes?.(run.notes);
      await load();
    } catch (reason) {
      tell(reason);
    } finally {
      setBusy(false);
    }
  };

  return {
    runs,
    current,
    rows,
    busy,
    load,
    /** Shows a new order at once; saving it is the caller's. */
    arrange: (ids: number[]) => setLogs((all) => {
      const place = new Map(ids.map((id, index) => [id, index]));
      return [...all].sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
    }),
    choose: (run: Playthrough) => {
      if (busy || run.id === currentId) return;
      pick(run.id);
      void land(() => setCurrentPlaythrough(run.id));
    },
    add: (name: string) => land(() => addPlaythrough(gameId, name)),
    remove: (run: Playthrough) => land(() => deletePlaythrough(run.id)),
    rename: (id: string, name: string) => renamePlaythrough(id, name).then(load, tell),
  };
}
