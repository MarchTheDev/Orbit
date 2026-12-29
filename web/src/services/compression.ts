import { useSyncExternalStore } from 'react';
import type { Game } from '../types';
import { fmtBytes } from '../utils/format';
import { desktopOs } from '../utils/platform';
import { announce, say } from '../utils/toast';
import { compressGame, stopCompressing, type Packed } from './native';

/** Windows keeps games packed by itself. Linux has nothing like it to ask. */
export const canCompress = () => desktopOs() === 'windows';

interface Job {
  gameId: string;
  title: string;
  undo: boolean;
  smallest: boolean;
}
export interface Compression {
  /** What Orbit packed on this PC. It says nothing about any other one. */
  packed: Record<string, Omit<Packed, 'stopped'>>;
  running: (Job & { progress: number }) | null;
  waiting: Job[];
}

const KEY = 'orbit.compressed';
const listeners = new Set<() => void>();
let state: Compression | null = null;

function read(): Compression {
  if (state) return state;
  let packed: Compression['packed'] = {};
  try {
    packed = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Compression['packed'];
  } catch {
    // An unreadable list only means the sizes are not known until next time.
  }
  state = { packed, running: null, waiting: [] };
  return state;
}

function change(patch: Partial<Compression>) {
  state = { ...read(), ...patch };
  if (patch.packed) localStorage.setItem(KEY, JSON.stringify(patch.packed));
  listeners.forEach((listener) => listener());
}

export function useCompression(): Compression {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
}

function report(job: Job, result: Packed) {
  const saved = result.fullBytes - result.diskBytes;
  const gained = saved > result.fullBytes * 0.01;
  const { [job.gameId]: _, ...others } = read().packed;
  change({ packed: gained ? { ...others, [job.gameId]: { fullBytes: result.fullBytes, diskBytes: result.diskBytes, streams: result.streams } } : others });
  if (result.stopped) say(gained ? `Stopped. ${job.title} takes ${fmtBytes(saved)} less so far` : `Stopped. ${job.title} is as it was`);
  else if (job.undo) say(gained ? `Some files of ${job.title} stayed compressed` : `${job.title} is back to full size`, gained ? 'error' : 'ok');
  else if (!gained) say(`${job.title} could not be made smaller`);
  else announce({
    text: `${job.title} takes ${fmtBytes(saved)} less`,
    ...(result.streams && { detail: 'It streams from the drive while you play. If it loads slower now, press Undo.' }),
  });
}

/** One at a time: two would only fight over the same drive. */
async function work() {
  const { running, waiting } = read();
  const [job, ...rest] = waiting;
  if (running || !job) return;
  change({ running: { ...job, progress: 0 }, waiting: rest });
  try {
    report(job, await compressGame(job.gameId, job.undo, job.smallest, (progress) => change({ running: { ...job, progress } })));
  } catch (error) {
    say(error instanceof Error ? error.message : String(error), 'error');
  }
  change({ running: null });
  void work();
}

/** Line games up to be packed, or put back to full size. */
export function compress(games: Pick<Game, 'id' | 'title'>[], { undo = false, smallest = false } = {}) {
  const { running, waiting } = read();
  const busy = new Set([running?.gameId, ...waiting.map((job) => job.gameId)]);
  const jobs = games.filter((game) => !busy.has(game.id)).map((game) => ({ gameId: game.id, title: game.title, undo, smallest }));
  change({ waiting: [...waiting, ...jobs] });
  void work();
}

/** Stop the one running, and forget the ones that have not started. */
export function stopCompression() {
  change({ waiting: [] });
  void stopCompressing();
}
