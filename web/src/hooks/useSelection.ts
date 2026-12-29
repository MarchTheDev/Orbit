import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * Several games picked at once.
 *
 * Only what is on the shelf can be selected: a game that a search or a view
 * takes away is dropped, so an edit never reaches something out of sight.
 */
export function useSelection(ids: readonly string[]) {
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);

  const selected = useMemo(() => ids.filter((id) => picked.has(id)), [ids, picked]);

  const stop = useCallback(() => {
    setActive(false);
    setPicked(new Set());
    setAnchor(null);
  }, []);

  const start = useCallback((id?: string) => {
    setActive(true);
    if (id) {
      setPicked(new Set([id]));
      setAnchor(id);
    }
  }, []);

  /** Shift picks everything between the last press and this one. */
  const toggle = useCallback((id: string, range = false) => {
    setPicked((current) => {
      const next = new Set(ids.filter((item) => current.has(item)));
      const from = anchor ? ids.indexOf(anchor) : -1;
      const to = ids.indexOf(id);
      if (range && from >= 0 && to >= 0) {
        for (const item of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(item);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setAnchor(id);
  }, [anchor, ids]);

  const all = useCallback(() => setPicked(new Set(ids)), [ids]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      stop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, stop]);

  return { active, selected, has: (id: string) => picked.has(id), start, stop, toggle, all };
}
