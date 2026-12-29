import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

/** How far off the screen something is filled in, so scrolling never meets a gap. */
const MARGIN = '1200px 0px';

const waiting = new WeakMap<Element, () => void>();
let watcher: IntersectionObserver | null = null;

/** One watcher for all of them: a thousand would cost more than they save. */
function whenNear(element: Element, then: () => void): () => void {
  const root = document.querySelector('.orbit-scroll');
  // TV mode takes the page away, and brings back another one.
  if (watcher && watcher.root !== root) watcher = null;
  watcher ??= new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) waiting.get(target)?.();
  }, { root, rootMargin: MARGIN });
  const mine = watcher;
  waiting.set(element, then);
  mine.observe(element);
  return () => {
    waiting.delete(element);
    mine.unobserve(element);
  };
}

/**
 * A box that is there from the start and filled in once it is nearly on
 * screen. The box needs a height of its own until then.
 */
export function Near({ first, children, ...box }: HTMLAttributes<HTMLDivElement> & {
  /** On the first screen, so there is nothing to wait for. */
  first: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(first || typeof IntersectionObserver === 'undefined');
  useEffect(() => (near || !ref.current ? undefined : whenNear(ref.current, () => setNear(true))), [near]);
  return <div ref={ref} {...box}>{near && children}</div>;
}
