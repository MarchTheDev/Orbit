import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A part of the page that is filled in just before it is scrolled to.
 *
 * Achievements and captures are read from Steam and from the disk, which is not
 * worth doing for a page somebody opened only to press Play.
 */
export function LazySection({ id, children }: { id: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !box.current) return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setNear(true);
    }, { rootMargin: '200px' });
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, [near]);
  return <section ref={box} id={id} className="orbit-lazysection">{near && children}</section>;
}
