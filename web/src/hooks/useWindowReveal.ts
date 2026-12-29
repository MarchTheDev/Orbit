import { useEffect, useRef } from 'react';
import { isNative, windowReady } from '../services/native';
import { desktopOs } from '../utils/platform';

/** Show the native window only once there is something worth seeing in it. */
export function useWindowReveal(settingsLoaded: boolean) {
  const windowRevealScheduled = useRef(false);
  const windowRevealDone = useRef(false);

  // Linux takes long enough to map a hidden window that the opening has
  // already finished by the time the usual reveal runs. Ask for the window as
  // soon as this page exists, and let the opening wait until it is actually up.
  useEffect(() => {
    if (!isNative() || desktopOs() !== 'linux' || windowRevealDone.current) return;
    // Two frames, so the opening mark has actually been painted before the
    // window is mapped. Showing the empty first frame is what made the logo
    // look as if it was still loading.
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        windowRevealDone.current = true;
        windowRevealScheduled.current = true;
        void windowReady();
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  // Tauri keeps the window hidden until the app has loaded its saved theme and
  // painted the opening screen. Showing it on the first React frame exposed the
  // unthemed shell for a moment before the animation covered it.
  useEffect(() => {
    if (!settingsLoaded || windowRevealDone.current || windowRevealScheduled.current) return;
    windowRevealScheduled.current = true;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        windowRevealDone.current = true;
        void windowReady();
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
      if (!windowRevealDone.current) windowRevealScheduled.current = false;
    };
  }, [settingsLoaded]);
}
