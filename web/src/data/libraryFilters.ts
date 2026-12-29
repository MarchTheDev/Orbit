import type { LibraryFilter } from '../types';

/** The views every library starts with. */
export type Filter = LibraryFilter;
export type FilterDefinition = { id: Filter; label: string };

export const LIBRARY_FILTERS: FilterDefinition[] = [
  { id: 'all', label: 'All games' },
  { id: 'playing', label: 'Playing' },
  { id: 'favorites', label: 'Favorites' },
  // Last, because it is the one nobody needs every day, and it is the only way
  // back to a game that has been hidden.
  { id: 'hidden', label: 'Hidden' },
];

/** A saved order can be from an older version; newly added filters go last. */
export function orderedLibraryFilters(order?: Filter[]): FilterDefinition[] {
  // The order every library was given before Playing was a view of its own.
  if (!order?.length || order.join() === 'all,favorites,hidden') return LIBRARY_FILTERS;
  const byId = new Map(LIBRARY_FILTERS.map((item) => [item.id, item]));
  const seen = new Set<Filter>();
  const result: FilterDefinition[] = [];
  for (const id of order) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      result.push(item);
      seen.add(id);
    }
  }
  for (const item of LIBRARY_FILTERS) if (!seen.has(item.id)) result.push(item);
  return result;
}
