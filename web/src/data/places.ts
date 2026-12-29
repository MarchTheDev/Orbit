import type { Page } from '../types';

export interface Place {
  page: Page;
  label: string;
}

export interface PlaceGroup {
  label: string;
  places: Place[];
}

/** Every page in Orbit, as the sidebar lists it. Nothing is a level deeper. */
export const PLACE_GROUPS: PlaceGroup[] = [
  {
    label: 'Browse',
    places: [
      { page: 'home', label: 'Home' },
      { page: 'library', label: 'Library' },
      { page: 'roms', label: 'ROMs' },
    ],
  },
  {
    label: 'Track',
    places: [
      { page: 'backlog', label: 'Backlog' },
      { page: 'releases', label: 'Releases' },
      { page: 'logs', label: 'Journal' },
      { page: 'sessions', label: 'Sessions' },
      { page: 'statistics', label: 'Statistics' },
      { page: 'album', label: 'Album' },
    ],
  },
  {
    label: 'Manage',
    places: [
      { page: 'storage', label: 'Storage' },
      { page: 'saves', label: 'Saves' },
      { page: 'launchers', label: 'Launchers' },
      { page: 'controllers', label: 'Controllers' },
      { page: 'sync', label: 'Sync' },
    ],
  },
];

/** Reading order, which is the order the shoulder buttons walk. */
export const PAGES: Page[] = [...PLACE_GROUPS.flatMap((group) => group.places.map((place) => place.page)), 'settings'];

export function neighbourPage(page: Page, direction: 'left' | 'right'): Page {
  const step = direction === 'right' ? 1 : -1;
  return PAGES[(PAGES.indexOf(page) + step + PAGES.length) % PAGES.length];
}
