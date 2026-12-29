import { useCallback, useEffect, useRef } from 'react';
import type { Page } from '../types';

/** A place the window has been: a page, and the game open on it, if any. */
export interface Step {
  page: Page;
  selectedId: string | null;
}

const LIMIT = 60;

/** Two steps are the same place when only the game being looked at differs. */
export const samePlace = (a: Step, b: Step) => a.page === b.page && (a.selectedId !== null) === (b.selectedId !== null);

/**
 * Back and forward, for the mouse's side buttons and Alt with an arrow.
 *
 * Orbit has no URLs to hand to the webview, so the steps are kept here. A step
 * that is being replayed is not recorded again, or Back would bounce.
 */
export function useWindowHistory(here: Step, open: (step: Step) => void, enabled: boolean) {
  const back = useRef<Step[]>([]);
  const ahead = useRef<Step[]>([]);
  const shown = useRef(here);
  const replaying = useRef(false);
  const { page, selectedId } = here;

  useEffect(() => {
    const step = { page, selectedId };
    if (!replaying.current && !samePlace(shown.current, step)) {
      back.current = [...back.current, shown.current].slice(-LIMIT);
      ahead.current = [];
    }
    replaying.current = false;
    shown.current = step;
  }, [page, selectedId]);

  const go = useCallback((direction: -1 | 1) => {
    const [from, to] = direction === -1 ? [back, ahead] : [ahead, back];
    let step = from.current.pop();
    while (step && samePlace(step, shown.current)) step = from.current.pop();
    if (!step) return;
    to.current.push(shown.current);
    replaying.current = true;
    open(step);
  }, [open]);

  // The webview keeps a history of its own, and it would leave Orbit for a
  // page it never had, so its answer to these buttons is suppressed.
  useEffect(() => {
    if (!enabled) return;
    const onMouse = (event: MouseEvent) => {
      if (event.button !== 3 && event.button !== 4) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type === 'mousedown') go(event.button === 3 ? -1 : 1);
    };
    const onKey = (event: KeyboardEvent) => {
      const isBack = event.key === 'BrowserBack' || (event.altKey && event.key === 'ArrowLeft');
      const isForward = event.key === 'BrowserForward' || (event.altKey && event.key === 'ArrowRight');
      if (event.ctrlKey || event.metaKey || (!isBack && !isForward)) return;
      event.preventDefault();
      go(isBack ? -1 : 1);
    };
    window.addEventListener('mousedown', onMouse);
    window.addEventListener('auxclick', onMouse);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onMouse);
      window.removeEventListener('auxclick', onMouse);
      window.removeEventListener('keydown', onKey);
    };
  }, [enabled, go]);

  return go;
}
