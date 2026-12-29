import { useCallback, useState } from 'react';
import type { LibraryGroup } from '../utils/libraryQuery';
import type { CoverCorners, CoverLabel, CoverShape } from '../types';

/** How the shelf is drawn, as opposed to which games are on it. */
export interface LibraryDisplay {
  layout: 'covers' | 'spines' | 'list';
  group: LibraryGroup;
  shape: CoverShape;
  corners: CoverCorners;
  label: CoverLabel;
  /** `auto` lets a wide picture sit whole in a tall frame. */
  fit: 'auto' | 'cover' | 'contain';
}

export const DEFAULT_DISPLAY: LibraryDisplay = {
  layout: 'covers',
  group: 'none',
  shape: '3:4',
  corners: 'soft',
  label: 'title-info',
  fit: 'auto',
};

const CHOICES: { [K in keyof LibraryDisplay]: readonly LibraryDisplay[K][] } = {
  layout: ['covers', 'spines', 'list'],
  group: ['none', 'status', 'genre', 'start', 'length'],
  shape: ['2:3', '3:4', '1:1', '16:9'],
  corners: ['square', 'soft', 'round'],
  label: ['nothing', 'title', 'title-info'],
  fit: ['auto', 'cover', 'contain'],
};

const KEY = 'orbit.library.display';

/** Where each choice lived before they were kept together. */
const OLD_KEYS: Partial<Record<keyof LibraryDisplay, string>> = {
  shape: 'orbit.library.shape',
  corners: 'orbit.library.corners',
  label: 'orbit.library.label',
  fit: 'orbit.library.fit',
};

export function readDisplay(storage: Pick<Storage, 'getItem'>): LibraryDisplay {
  let stored: Record<string, unknown> = {};
  try {
    stored = JSON.parse(storage.getItem(KEY) ?? 'null') ?? {};
  } catch {
    // A damaged value is no reason to lose the shelf.
  }
  const pick = <K extends keyof LibraryDisplay>(key: K): LibraryDisplay[K] => {
    const oldKey = OLD_KEYS[key];
    const value = stored[key] ?? (oldKey ? storage.getItem(oldKey) : null);
    return (CHOICES[key] as readonly unknown[]).includes(value) ? value as LibraryDisplay[K] : DEFAULT_DISPLAY[key];
  };
  return { layout: pick('layout'), group: pick('group'), shape: pick('shape'), corners: pick('corners'), label: pick('label'), fit: pick('fit') };
}

export function useLibraryDisplay() {
  const [display, setDisplay] = useState(() => readDisplay(localStorage));
  const change = useCallback((patch: Partial<LibraryDisplay>) => {
    setDisplay((current) => {
      const next = { ...current, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [display, change] as const;
}
