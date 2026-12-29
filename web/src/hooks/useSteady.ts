import { useMemo, useRef } from 'react';

type Callbacks = Record<string, (...args: never[]) => unknown>;

/**
 * The same functions for as long as the page is open, each calling the newest
 * one. A thousand tiles given these are left alone when one of them changes.
 */
export function useSteady<T extends object>(actions: T): T {
  const latest = useRef(actions);
  latest.current = actions;
  const names = Object.keys(actions).join();
  return useMemo(() => {
    const call = (name: string) => (...args: never[]) => (latest.current as Callbacks)[name](...args);
    return Object.fromEntries(names.split(',').map((name) => [name, call(name)])) as unknown as T;
  }, [names]);
}
