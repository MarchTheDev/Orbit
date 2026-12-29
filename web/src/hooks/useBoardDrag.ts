import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

const START_PX = 6;
const EDGE_PX = 72;

/** Where the held card would land: a column, and the card it goes in front of. */
export interface BoardSpot {
  column: string;
  before: string | null;
}

interface Held {
  id: string;
  card: HTMLElement;
  board: HTMLElement;
  scroller: HTMLElement | null;
  x: number;
  y: number;
  scrollTop: number;
  live: boolean;
  spot: BoardSpot | null;
}

/**
 * Moving a card between columns with the mouse or a pen.
 *
 * The system's own drag and drop is taken in the desktop window, where it is
 * how folders are added, so this follows the pointer itself. Touch scrolls the
 * page instead, and the card's menu does the same job there and on a
 * controller. Columns carry `data-board-column`, cards `data-board-card`.
 */
export function useBoardDrag(onDrop: (id: string, spot: BoardSpot) => void) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [spot, setSpot] = useState<BoardSpot | null>(null);
  const held = useRef<Held | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  useEffect(() => {
    const findSpot = ({ board, id }: Held, x: number, y: number): BoardSpot | null => {
      const columns = [...board.querySelectorAll<HTMLElement>('[data-board-column]')];
      const column = columns.find((candidate) => {
        const box = candidate.getBoundingClientRect();
        // Stacked columns share the same width, so height decides between them.
        const stacked = columns.some((other) => other !== candidate && Math.abs(other.getBoundingClientRect().left - box.left) < 4);
        return x >= box.left && x <= box.right && (!stacked || (y >= box.top && y <= box.bottom));
      });
      if (!column) return null;
      const cards = [...column.querySelectorAll<HTMLElement>('[data-board-card]')].filter((card) => card.dataset.boardCard !== id);
      const next = cards.find((card) => {
        const box = card.getBoundingClientRect();
        return y < box.top + box.height / 2;
      });
      return { column: column.dataset.boardColumn!, before: next?.dataset.boardCard ?? null };
    };

    const move = (event: PointerEvent) => {
      const now = held.current;
      if (!now) return;
      const { clientX: x, clientY: y } = event;
      if (!now.live) {
        if (Math.hypot(x - now.x, y - now.y) < START_PX) return;
        now.live = true;
        setDragging(now.id);
        document.body.style.userSelect = 'none';
      }
      if (now.scroller) {
        const box = now.scroller.getBoundingClientRect();
        if (y < box.top + EDGE_PX) now.scroller.scrollTop -= 14;
        else if (y > box.bottom - EDGE_PX) now.scroller.scrollTop += 14;
      }
      const scrolled = (now.scroller?.scrollTop ?? 0) - now.scrollTop;
      now.card.style.transform = `translate(${x - now.x}px, ${y - now.y + scrolled}px)`;
      const next = findSpot(now, x, y);
      if (next?.column !== now.spot?.column || next?.before !== now.spot?.before) {
        now.spot = next;
        setSpot(next);
      }
    };

    const finish = (keep: boolean) => {
      const now = held.current;
      held.current = null;
      if (!now?.live) return;
      now.card.style.transform = '';
      document.body.style.userSelect = '';
      setDragging(null);
      setSpot(null);
      if (keep && now.spot) drop.current(now.id, now.spot);
      // The press that ends a drag is not also a click on the card.
      const swallow = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, true), 80);
    };

    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !held.current?.live) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    return () => {
      cancel();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
    };
  }, []);

  const bind = (id: string) => ({
    'data-board-card': id,
    onDragStart: (event: { preventDefault: () => void }) => event.preventDefault(),
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      const board = event.currentTarget.closest<HTMLElement>('[data-board]');
      if (event.button !== 0 || event.pointerType === 'touch' || !board) return;
      const scroller = event.currentTarget.closest<HTMLElement>('.orbit-scroll');
      held.current = {
        id,
        card: event.currentTarget,
        board,
        scroller,
        x: event.clientX,
        y: event.clientY,
        scrollTop: scroller?.scrollTop ?? 0,
        live: false,
        spot: null,
      };
    },
  });

  return { bind, dragging, spot };
}
