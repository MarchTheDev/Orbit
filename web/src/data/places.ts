import type { Page } from '../types';

/**
 * The five places in Orbit, and the rooms inside each.
 *
 * The top bar shows the places and nothing else. A place with more than one
 * room shows them where its title would be, so there is never a second menu.
 */
export type PlaceId = 'library' | 'plan' | 'activity' | 'storage' | 'settings';

export interface Room {
  page: Page;
  label: string;
}

export interface Place {
  id: PlaceId;
  label: string;
  /** The first room is the one the top bar opens. */
  rooms: [Room, ...Room[]];
}

export const PLACES: Place[] = [
  { id: 'library', label: 'Library', rooms: [{ page: 'library', label: 'Library' }] },
  { id: 'plan', label: 'Plan', rooms: [{ page: 'backlog', label: 'Backlog' }] },
  {
    id: 'activity',
    label: 'Activity',
    rooms: [
      { page: 'statistics', label: 'Overview' },
      { page: 'sessions', label: 'Sessions' },
      { page: 'logs', label: 'Journal' },
      { page: 'album', label: 'Album' },
    ],
  },
  {
    id: 'storage',
    label: 'Storage',
    rooms: [
      { page: 'storage', label: 'Disk' },
      { page: 'saves', label: 'Saves' },
    ],
  },
  { id: 'settings', label: 'Settings', rooms: [{ page: 'settings', label: 'Settings' }] },
];

export function placeOf(page: Page): Place {
  return PLACES.find((place) => place.rooms.some((room) => room.page === page)) ?? PLACES[0];
}

/** Every room in reading order, which is the order the shoulder buttons walk. */
export const ROOMS: Room[] = PLACES.flatMap((place) => place.rooms);

export function neighbourPage(page: Page, direction: 'left' | 'right'): Page {
  const index = ROOMS.findIndex((room) => room.page === page);
  const step = direction === 'right' ? 1 : -1;
  return ROOMS[(index + step + ROOMS.length) % ROOMS.length].page;
}
