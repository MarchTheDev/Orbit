/**
 * Where a dragged row lands in a list.
 *
 * `after` is which half of the row under the pointer the drag was released on,
 * which is what lets a drag go both ways: dropping on the lower half of a row
 * puts the thing after it, the upper half puts it before. Without that, dragging
 * downwards only ever moved a row one place, because it was always placed before
 * the row it was dropped on.
 *
 * The awkward case that leaves is dropping on the upper half of the row directly
 * below the one being moved, or the lower half of the row directly above it:
 * both describe the place it already is, and a drag that changes nothing reads
 * as a drag that did not work. Those are nudged one place in the direction of
 * travel, so every drag that reaches another row moves something. That is what
 * made reordering the tabs in Settings look broken: the rows are one line tall,
 * so the halfway mark is a few pixels in and almost every drop landed on the
 * no-op half.
 */
/**
 * Put the dragged item in the place of the one it was dropped on.
 *
 * A tall row has no visible "before" and "after". Dropping on a card means
 * that card's place, not the slot one above or below it. Using the halfway
 * mark made Saves land one position off, so the drag had to overshoot.
 */
/** One card in a grid, as the pointer sees it. */
export interface CardRect {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Which card a pointer is on, in a grid.
 *
 * A vertical list can use height alone. A grid has several cards on the same
 * row, so the card under the pointer is the one whose box contains it. A drop
 * in the gap between two cards belongs to the nearer one, and a drop far from
 * every card is not a reorder.
 */
export function cardAt(cards: CardRect[], x: number, y: number, heldId: string): string | null {
  const others = cards.filter((card) => card.id !== heldId && card.width > 0 && card.height > 0);
  if (others.length === 0) return null;
  const hit = others.find(
    (card) => x >= card.left && x <= card.left + card.width && y >= card.top && y <= card.top + card.height,
  );
  if (hit) return hit.id;
  let best = others[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const card of others) {
    const dist = Math.hypot(card.left + card.width / 2 - x, card.top + card.height / 2 - y);
    if (dist < bestDist) {
      best = card;
      bestDist = dist;
    }
  }
  if (bestDist > Math.max(best.width, best.height)) return null;
  return best.id;
}

export function takePlace(ids: string[], fromId: string, toId: string): string[] {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = ids.filter((id) => id !== fromId);
  next.splice(to, 0, fromId);
  return next;
}

export function moveInOrder(ids: string[], fromId: string, toId: string, after: boolean): string[] {
  if (fromId === toId) return ids;
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0) return ids;

  // The order without the thing being moved, which is the list the new index
  // has to be counted in.
  const next = ids.filter((id) => id !== fromId);
  const at = next.indexOf(toId) + (after ? 1 : 0);
  const land = at === from ? from + (to > from ? 1 : -1) : at;
  next.splice(Math.max(0, Math.min(next.length, land)), 0, fromId);
  return next;
}

/** One row of a vertical list, as the pointer sees it. */
export interface RowRect {
  id: string;
  /** Distance from the top of the viewport to the top of the row. */
  top: number;
  height: number;
}

/**
 * Which row a pointer at this height belongs to, in a vertical list.
 *
 * The rows are walked in the order they are drawn and the pointer is compared
 * with the middle of each: the last row whose middle has been passed is the row
 * the thing lands after. Passing none of them means the top of the list, and
 * being below all of them means the bottom, because the last row is then the one
 * that was passed.
 *
 * Working from the pointer's height rather than from whatever element happens to
 * be under it is what makes a list of one-line rows usable: the few pixels of
 * the gap between two rows, and the space past the last row, are not dead zones
 * that silently throw a drag away.
 */
export function slotAt(rows: RowRect[], y: number): { id: string; after: boolean } | null {
  if (rows.length === 0) return null;
  let above: RowRect | null = null;
  for (const row of rows) {
    if (y > row.top + row.height / 2) above = row;
  }
  if (!above) return { id: rows[0].id, after: false };
  return { id: above.id, after: true };
}

/**
 * Put one thing directly before another, or after the last of its new group
 * when it was dropped below all of them.
 */
export function placeBefore(ids: string[], id: string, before: string | null, group: string[]): string[] {
  const next = ids.filter((other) => other !== id);
  const rest = group.filter((other) => other !== id);
  const last = rest[rest.length - 1];
  const at = before ? next.indexOf(before) : last ? next.indexOf(last) + 1 : next.length;
  next.splice(at < 0 ? next.length : at, 0, id);
  return next;
}
