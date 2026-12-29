import type { Session } from '../types';

export type Period = 'week' | 'fortnight' | 'month' | 'year' | 'all';

export const PERIODS: { value: Period; label: string; said: string; unit: 'day' | 'month' | 'year' }[] = [
  { value: 'week', label: 'Week', said: 'in the last 7 days', unit: 'day' },
  { value: 'fortnight', label: '2 weeks', said: 'in the last 14 days', unit: 'day' },
  { value: 'month', label: 'Month', said: 'in the last 30 days', unit: 'day' },
  { value: 'year', label: 'Year', said: 'in the last 12 months', unit: 'month' },
  { value: 'all', label: 'All time', said: 'since you started', unit: 'year' },
];
const DAYS: Partial<Record<Period, number>> = { week: 7, fortnight: 14, month: 30 };

/** One bar: a day, a month or a year. */
export interface Bin {
  start: number;
  /** The date in full, for reading out. */
  label: string;
  /** What fits under a bar. */
  short: string;
  total: number;
  /** Seconds of each game in it. */
  byGame: Map<string, number>;
}

const seconds = (date: Date) => date.getTime() / 1000;
const say = (date: Date, format: Intl.DateTimeFormatOptions) => date.toLocaleDateString(undefined, format);

function emptyBins(period: Period, first: Date, now: Date): Bin[] {
  const bin = (date: Date, label: string, short: string): Bin => ({ start: seconds(date), label, short, total: 0, byGame: new Map() });
  const days = DAYS[period];
  if (days) {
    return Array.from({ length: days }, (_, index) => {
      // Counted on the calendar, so a day with a clock change stays one day.
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index));
      const short = period === 'week' ? say(day, { weekday: 'short' }) : String(day.getDate());
      return bin(day, say(day, { weekday: 'long', day: 'numeric', month: 'long' }), short);
    });
  }
  if (period === 'year') {
    return Array.from({ length: 12 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
      return bin(month, say(month, { month: 'long', year: 'numeric' }), say(month, { month: 'short' }));
    });
  }
  const from = Math.min(first.getFullYear(), now.getFullYear());
  return Array.from({ length: now.getFullYear() - from + 1 }, (_, index) => {
    const year = String(from + index);
    return bin(new Date(from + index, 0, 1), year, year);
  });
}

/** Sessions added up into the bars of one period, oldest first. */
export function binSessions(sessions: Session[], period: Period, now = new Date()): Bin[] {
  const first = sessions.reduce((earliest, row) => Math.min(earliest, row.startedAt), seconds(now));
  const bins = emptyBins(period, new Date(first * 1000), now);
  for (const { startedAt, durationSecs, gameId } of sessions) {
    // Bars run in order, so a session belongs to the last one it is not before.
    let index = bins.length - 1;
    while (index >= 0 && bins[index].start > startedAt) index -= 1;
    if (index < 0 || durationSecs <= 0) continue;
    bins[index].total += durationSecs;
    bins[index].byGame.set(gameId, (bins[index].byGame.get(gameId) ?? 0) + durationSecs);
  }
  return bins;
}

/** Seconds of each game over the bars, most first. */
export function rankGames(bins: Bin[]): [id: string, secs: number][] {
  const totals = new Map<string, number>();
  for (const { byGame } of bins) for (const [id, secs] of byGame) totals.set(id, (totals.get(id) ?? 0) + secs);
  return [...totals].sort((a, b) => b[1] - a[1]);
}
