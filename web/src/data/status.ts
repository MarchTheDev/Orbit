import type { GameStatus } from '../types';

/** The four places a game can be in, in the words used everywhere. */
export const STATUS_OPTIONS: { value: GameStatus; label: string }[] = [
  { value: 'playing', label: 'Playing' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'completed', label: 'Completed' },
  { value: 'dropped', label: 'Dropped' },
];

export function statusLabel(status: GameStatus): string {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}
