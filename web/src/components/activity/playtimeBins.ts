import type { Session } from '../../types';

export type Period = 'week' | 'fortnight' | 'month' | 'year' | 'all';

export const PERIOD_LABEL: Record<Period, string> = {
  week: 'in the last 7 days',
  fortnight: 'in the last 14 days',
  month: 'in the last 30 days',
  year: 'in the last year',
  all: 'all time',
};

export function periodStart(period: Period, now: number): number {
  const todays = startOfDay(now);
  if (period === 'week') return todays - 6 * DAY;
  if (period === 'fortnight') return todays - 13 * DAY;
  if (period === 'month') return todays - 29 * DAY;
  if (period === 'year') return todays - 364 * DAY;
  return 0;
}

export function isDailyPeriod(period: Period): boolean {
  return period === 'week' || period === 'fortnight' || period === 'month';
}
export const DAY = 86_400;

export function startOfDay(unixSeconds: number): number {
  const date = new Date(unixSeconds * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 1000;
}

export function dayKey(unixSeconds: number): string {
  const date = new Date(unixSeconds * 1000);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Color-blind-checked high-separation series so adjacent games are unmistakable. */
export const CHART_SERIES = [
  '#3987e5', // cobalt
  '#e06332', // coral
  '#1db584', // emerald
  '#eab308', // amber
  '#e0528a', // rose
  '#9b87f5', // violet
  '#22d3ee', // cyan
  '#a3e635', // lime
] as const;

export const OTHER_SERIES_COLOUR = 'color-mix(in srgb, var(--c-text) 28%, transparent)';

export function seriesColour(id: string, topIds: string[]): string {
  if (id === 'other') return OTHER_SERIES_COLOUR;
  const idx = topIds.indexOf(id);
  return idx >= 0 ? CHART_SERIES[idx % CHART_SERIES.length] : OTHER_SERIES_COLOUR;
}

export function niceAxisCeiling(maxSecs: number): number {
  if (maxSecs <= 0) return 3600;
  const mins = maxSecs / 60;
  const steps = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 960, 1440];
  for (const step of steps) {
    if (mins <= step) return step * 60;
  }
  const hours = Math.ceil(maxSecs / 3600);
  const niceHourStep = hours <= 40 ? 5 : hours <= 100 ? 10 : hours <= 250 ? 25 : 50;
  return Math.ceil(hours / niceHourStep) * niceHourStep * 3600;
}

export function fmtAxisTick(secs: number): string {
  if (secs <= 0) return '0';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = secs / 3600;
  return Number.isInteger(hrs) ? `${hrs}h` : `${hrs.toFixed(1)}h`;
}

export interface Bin {
  key: string;
  label: string;
  shortLabel: string;
  isToday?: boolean;
  total: number;
  /** Per game, ordered consistently by series rank for clean stacked bands. */
  parts: { id: string; secs: number }[];
}

/**
 * One bar chart's worth of sessions, bucketed by the period.
 *
 * A month is read by day, a year by month, and everything by year, which is
 * the only grouping that stays honest over an arbitrary span. Games outside
 * the eight biggest of the period are folded into one neutral band so the chart
 * stays legible rather than a patchwork.
 */
export function buildBins(sessions: Session[], period: Period, now: number): { bins: Bin[]; topIds: string[] } {
  const todays = startOfDay(now);
  const since = periodStart(period, now);
  const usable = sessions.filter((row) => row.startedAt >= since && row.durationSecs > 0);

  const totals = new Map<string, number>();
  for (const row of usable) totals.set(row.gameId, (totals.get(row.gameId) ?? 0) + row.durationSecs);
  const topIds = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, CHART_SERIES.length).map(([id]) => id);
  const kept = new Set(topIds);
  const seriesOrder = new Map<string, number>(topIds.map((id, idx) => [id, idx]));
  seriesOrder.set('other', topIds.length + 1);

  const startMs = new Date((period === 'all' && usable.length > 0 ? Math.min(...usable.map((row) => row.startedAt)) : since) * 1000);
  const bins: Bin[] = [];

  if (isDailyPeriod(period)) {
    const daySpan = period === 'week' ? 7 : period === 'fortnight' ? 14 : 30;
    for (let index = daySpan - 1; index >= 0; index -= 1) {
      const start = todays - index * DAY;
      const date = new Date(start * 1000);
      const shortLabel =
        index === 0
          ? 'Today'
          : period === 'week'
            ? date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
            : period === 'fortnight'
              ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
              : date.getDate() === 1
                ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                : String(date.getDate());
      bins.push({
        key: String(start),
        label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
        shortLabel,
        isToday: index === 0,
        total: 0,
        parts: [],
      });
    }
  } else if (period === 'year') {
    const nowDate = new Date(now * 1000);
    for (let index = 11; index >= 0; index -= 1) {
      const start = new Date(nowDate.getFullYear(), nowDate.getMonth() - index, 1).getTime() / 1000;
      const d = new Date(start * 1000);
      bins.push({
        key: String(start),
        label: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        shortLabel: d.toLocaleDateString(undefined, { month: 'short' }),
        isToday: index === 0,
        total: 0,
        parts: [],
      });
    }
  } else {
    const firstYear = startMs.getFullYear();
    const lastYear = new Date(now * 1000).getFullYear();
    const from = Math.min(firstYear, lastYear);
    for (let year = from; year <= lastYear; year += 1) {
      bins.push({
        key: String(year),
        label: String(year),
        shortLabel: String(year),
        isToday: year === lastYear,
        total: 0,
        parts: [],
      });
    }
  }

  const byPart = bins.map(() => new Map<string, number>());

  for (const row of usable) {
    const index = isDailyPeriod(period)
      ? bins.findIndex((bin) => Number(bin.key) === startOfDay(row.startedAt))
      : period === 'year'
        ? (() => {
            const date = new Date(row.startedAt * 1000);
            const start = new Date(date.getFullYear(), date.getMonth(), 1).getTime() / 1000;
            return bins.findIndex((bin) => Number(bin.key) === start);
          })()
        : bins.findIndex((bin) => Number(bin.key) === new Date(row.startedAt * 1000).getFullYear());
    if (index < 0) continue;
    const id = kept.has(row.gameId) ? row.gameId : 'other';
    byPart[index].set(id, (byPart[index].get(id) ?? 0) + row.durationSecs);
    bins[index].total += row.durationSecs;
  }

  bins.forEach((bin, index) => {
    bin.parts = [...byPart[index].entries()]
      .map(([id, secs]) => ({ id, secs }))
      .sort((a, b) => (seriesOrder.get(a.id) ?? 99) - (seriesOrder.get(b.id) ?? 99));
  });

  return { bins, topIds };
}
