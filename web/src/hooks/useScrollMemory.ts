import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Page } from '../types';

/**
 * A new page starts at its top, and closing a game returns to the exact spot
 * on the shelf it was opened from.
 */
export function useScrollMemory(scroller: RefObject<HTMLElement | null>, page: Page, gameOpen: boolean) {
  const place = useRef(0);
  const open = useRef(gameOpen);
  open.current = gameOpen;

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onScroll = () => {
      if (!open.current) place.current = element.scrollTop;
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => element.removeEventListener('scroll', onScroll);
  });

  useLayoutEffect(() => {
    place.current = 0;
    scroller.current?.scrollTo({ top: 0 });
  }, [page, scroller]);

  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: gameOpen ? 0 : place.current });
  }, [gameOpen, scroller]);
}
