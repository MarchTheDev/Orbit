import { padDistance, type PadBox } from './gamepad';

export type Direction = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function visible(el: HTMLElement): boolean {
  if (el.getAttribute('disabled') !== null || el.getAttribute('aria-hidden') === 'true') return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
}

/** Every control inside `root` that a stick may land on, in document order. */
export function focusables(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => {
    if (!visible(el)) return false;
    // The star and the edit button sit on the tile. A stick should land on the
    // game, not on a control that only appears when the pointer is over it.
    if (el.closest('[data-orbit-pad-skip]')) return false;
    const tile = el.closest('[data-orbit-pad="tile"]');
    return !tile || tile === el;
  });
}

function boxOf(el: HTMLElement): PadBox {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
}

/**
 * The next control in a direction.
 *
 * Document order is wrong for a grid of covers: right should mean the tile to
 * the right, not the next button in the markup. The nearest edge in that
 * direction wins.
 */
export function nearest(from: HTMLElement, direction: Direction, among: readonly HTMLElement[]): HTMLElement | null {
  const origin = boxOf(from);
  let best: { el: HTMLElement; score: number } | null = null;
  for (const el of among) {
    if (el === from) continue;
    const score = padDistance(origin, boxOf(el), direction);
    if (score !== null && (!best || score < best.score)) best = { el, score };
  }
  return best?.el ?? null;
}
