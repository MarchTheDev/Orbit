import type { GameStatus } from '../types';

/** The four places a game can be in, in the words used everywhere. */
export const STATUS_OPTIONS: { value: GameStatus; label: string }[] = [
  { value: 'playing', label: 'Playing' },
  { value: 'backlog', label: 'Up next' },
  { value: 'completed', label: 'Finished' },
  { value: 'dropped', label: 'Set aside' },
];

export function statusLabel(status: GameStatus): string {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}
