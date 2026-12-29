import { useCallback, useEffect, useRef, useState } from 'react';
import { onFileDrop } from '../services/desktop';
import { isNative, onOpenExeRequested, takeOpenExePaths } from '../services/native';

/**
 * Programs handed to Orbit from outside: dropped on the window, or sent by
 * Explorer's right-click menu. Both open the Add dialog with the paths in it.
 *
 * Returns whether something is being dragged over the window.
 */
export function useIncomingPrograms(onPrograms: (paths: string[]) => void): boolean {
  const [dragOver, setDragOver] = useState(false);
  const deliver = useRef(onPrograms);
  deliver.current = onPrograms;

  const receiveOpenExePaths = useCallback((paths: string[]) => {
    if (paths.length > 0) deliver.current(paths);
  }, []);

  // The first launch reads its command line once; later Explorer invocations
  // are delivered by the single-instance bridge. Subscribe before draining the
  // initial queue so a request cannot slip between the two.
  useEffect(() => {
    if (!isNative()) return;
    let alive = true;
    let dispose: (() => void) | undefined;
    const drainOpenExeQueue = () => {
      void takeOpenExePaths().then((paths) => {
        if (alive) receiveOpenExePaths(paths);
      }).catch((error) => console.warn('Could not read an Explorer request', error));
    };

    void (async () => {
      try {
        const unlisten = await onOpenExeRequested(drainOpenExeQueue);
        if (!alive) {
          unlisten();
          return;
        }
        dispose = unlisten;
        receiveOpenExePaths(await takeOpenExePaths());
      } catch (error) {
        console.warn('Could not listen for Explorer requests', error);
      }
    })();

    return () => {
      alive = false;
      dispose?.();
    };
  }, [receiveOpenExePaths]);

  useEffect(() => {
    let dispose: (() => void) | undefined;
    let alive = true;
    void onFileDrop((state) => {
      setDragOver(state.type === 'enter' || state.type === 'over');
      if (state.type === 'drop') receiveOpenExePaths(state.paths);
    }).then((stop) => {
      if (alive) dispose = stop;
      else stop();
    });
    return () => {
      alive = false;
      dispose?.();
    };
  }, [receiveOpenExePaths]);

  return dragOver;
}
