import { useEffect, useState } from 'react';
import type { TvOrder } from '../utils/tvGames';

/** How TV mode looks on this machine. */
export interface TvPrefs {
  /** The order of All games. The first screen is always last played first. */
  order: TvOrder;
  scope: 'all' | 'startable';
  cover: 'compact' | 'standard' | 'large';
  dim: 'soft' | 'balanced' | 'deep';
  /** The game's picture behind the page. */
  backdrop: boolean;
}

// The name from earlier versions, so choices made there still hold.
const KEY = 'orbit.stardeck';
const DEFAULTS: TvPrefs = { order: 'recent', scope: 'all', cover: 'standard', dim: 'balanced', backdrop: true };

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function read(): TvPrefs {
  try {
    const saved = (JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}) as Record<string, unknown>;
    return {
      order: oneOf(saved.order, ['recent', 'az'], DEFAULTS.order),
      scope: oneOf(saved.scope, ['all', 'startable'], DEFAULTS.scope),
      cover: oneOf(saved.cover, ['compact', 'standard', 'large'], DEFAULTS.cover),
      dim: oneOf(saved.dim, ['soft', 'balanced', 'deep'], DEFAULTS.dim),
      backdrop: saved.backdrop !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

export function useTvPrefs() {
  const [prefs, setPrefs] = useState(read);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // Without storage the choice holds until Orbit closes.
    }
  }, [prefs]);
  return [prefs, (change: Partial<TvPrefs>) => setPrefs((current) => ({ ...current, ...change }))] as const;
}
