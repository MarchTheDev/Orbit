import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LibraryQuery, LibraryView, Settings, SortKey } from '../types';
import { orderedLibraryFilters } from '../data/libraryFilters';
import { BUILT_IN_VIEWS, EVERYTHING, normalizeQuery } from '../utils/libraryQuery';
import { uid } from '../utils/format';

const KEY = 'orbit.library.view';

interface OpenView {
  id: string;
  query: LibraryQuery;
  /** The order last chosen in each view, so leaving one does not reset it. */
  sorts: Record<string, SortKey>;
}

function readOpenView(): OpenView {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<OpenView> | null;
    if (stored?.id) return { id: stored.id, query: normalizeQuery(stored.query), sorts: stored.sorts ?? {} };
  } catch {
    // A damaged value opens the whole library, which is always a safe place.
  }
  // What the two separate choices were called before views existed.
  const sort = normalizeQuery({ sort: localStorage.getItem('orbit.sort') as SortKey }).sort;
  return { id: 'all', query: { ...EVERYTHING, sort }, sorts: { all: sort } };
}

/** The views on the shelf's title line, and the one that is open. */
export function useLibraryViews(settings: Settings | null, setSettings: (patch: (current: Settings) => Partial<Settings>) => void) {
  const [open, setOpen] = useState(readOpenView);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(open)), [open]);

  const saved = useMemo(
    () => (settings?.libraryViews ?? []).map((view) => ({ ...view, query: normalizeQuery(view.query) })),
    [settings?.libraryViews],
  );
  const views = useMemo(() => {
    const hidden = settings?.hiddenLibraryFilters ?? [];
    const builtIn = orderedLibraryFilters(settings?.libraryFilterOrder)
      .filter((item) => item.id === 'all' || !hidden.includes(item.id))
      .flatMap((item) => BUILT_IN_VIEWS.find((view) => view.id === item.id) ?? []);
    return [...builtIn, ...saved];
  }, [saved, settings?.hiddenLibraryFilters, settings?.libraryFilterOrder]);

  // A view that was deleted, or hidden in Settings, gives way to everything.
  const known = views.find((view) => view.id === open.id);
  const active = known ?? BUILT_IN_VIEWS[0];
  const query = known || !settings ? open.query : EVERYTHING;

  const openView = useCallback((view: LibraryView, patch: Partial<LibraryQuery> = {}) => {
    setOpen((current) => ({
      ...current,
      id: view.id,
      query: { ...view.query, sort: current.sorts[view.id] ?? view.query.sort, ...patch },
    }));
  }, []);

  const change = useCallback((patch: Partial<LibraryQuery>) => {
    setOpen((current) => {
      const next = { ...query, ...patch };
      return { id: active.id, query: next, sorts: { ...current.sorts, [active.id]: next.sort } };
    });
  }, [active.id, query]);

  const save = useCallback((name: string) => {
    const view: LibraryView = { id: uid(), name, query };
    setSettings((current) => ({ libraryViews: [...(current.libraryViews ?? []), view] }));
    setOpen((current) => ({ ...current, id: view.id, query }));
  }, [query, setSettings]);

  const update = useCallback((id: string) => {
    setSettings((current) => ({
      libraryViews: (current.libraryViews ?? []).map((view) => (view.id === id ? { ...view, query } : view)),
    }));
  }, [query, setSettings]);

  const remove = useCallback((id: string) => {
    setSettings((current) => ({ libraryViews: (current.libraryViews ?? []).filter((view) => view.id !== id) }));
    setOpen((current) => (current.id === id ? { ...current, id: 'all', query: { ...EVERYTHING, sort: current.sorts.all ?? 'title' } } : current));
  }, [setSettings]);

  return { views, saved, active, query, openView, change, save, update, remove };
}
