import { useEffect, useRef, type RefObject } from 'react';
import { focusables, nearest, type Direction } from '../utils/spatialFocus';

const DIRECTIONS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const SCROLL_STEP = 160;

interface TvKeys {
  back: () => void;
  /** Start: play the game in front, or stop the one running. */
  play: () => void;
  search: () => void;
  details: () => void;
  favorite: () => void;
  page: () => void;
  /** A letter from a real keyboard, or 'del'. */
  type: (key: string) => void;
}

/** A dialog that is not part of TV mode has the keys while it is open. */
const dialogOpen = () => Array.from(document.querySelectorAll('[role="dialog"]')).some((el) => !el.closest('[data-orbit-tv]'));

function sameLine(a: HTMLElement, b: HTMLElement): boolean {
  const one = a.getBoundingClientRect();
  const two = b.getBoundingClientRect();
  return one.top < two.bottom && two.top < one.bottom;
}

/** Focus something in TV mode and bring it into view. */
export function focusTv(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * Every way of steering TV mode: arrows, a real keyboard and a controller,
 * which sends the same arrows.
 */
export function useTvKeys(root: RefObject<HTMLElement | null>, keys: TvKeys) {
  const latest = useRef(keys);
  latest.current = keys;

  useEffect(() => {
    /** The options panel while it is open, otherwise the whole screen. */
    const layer = () => root.current?.querySelector<HTMLElement>('[role="dialog"]') ?? root.current;

    const move = (direction: Direction) => {
      const within = layer();
      if (!within) return;
      const current = document.activeElement instanceof HTMLElement && within.contains(document.activeElement) ? document.activeElement : null;
      const chosen = within.querySelector<HTMLElement>('[data-tv-cover][aria-current="true"]');
      if (!current) {
        focusTv(chosen ?? focusables(within)[0]);
        return;
      }
      const sideways = direction === 'left' || direction === 'right';
      // Sideways stays on its own line: the end of a row of buttons is the end.
      const next = nearest(current, direction, focusables(within).filter((el) => !sideways || sameLine(el, current)));
      if (next) {
        // Coming back to the row of covers means the game you left it on.
        const entersRow = !current.matches('[data-tv-cover]') && next.closest('.orbit-tv-row') !== null;
        focusTv(entersRow && chosen ? chosen : next);
        return;
      }
      if (direction === 'up' || direction === 'down') {
        within.querySelector('[data-tv-scroll]')?.scrollBy({ top: direction === 'down' ? SCROLL_STEP : -SCROLL_STEP });
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || dialogOpen()) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const direction = DIRECTIONS[event.key];
      if (direction) move(direction);
      else if (event.key === 'Escape') latest.current.back();
      else if (event.key === 'Backspace') latest.current.type('del');
      // Space presses the focused button until there is something to add it to.
      else if (event.key.length === 1 && (event.key !== ' ' || root.current?.querySelector('[data-tv-typed]'))) latest.current.type(event.key);
      else return;
      event.preventDefault();
    };

    const pad = (run: () => void) => () => {
      if (!dialogOpen()) run();
    };
    const listeners: [string, () => void][] = [
      ['orbit-pad-play', pad(() => latest.current.play())],
      ['orbit-pad-search', pad(() => latest.current.search())],
      ['orbit-pad-details', pad(() => latest.current.details())],
      ['orbit-pad-favorite', pad(() => latest.current.favorite())],
      ['orbit-pad-page', pad(() => latest.current.page())],
    ];
    window.addEventListener('keydown', onKey);
    for (const [name, run] of listeners) window.addEventListener(name, run);
    return () => {
      window.removeEventListener('keydown', onKey);
      for (const [name, run] of listeners) window.removeEventListener(name, run);
    };
  }, [root]);
}
