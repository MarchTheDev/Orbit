import { useEffect, useState } from 'react';
import type { Settings } from '../types';
import { ambient } from '../services/ambient';
import { isNative, setClockOffset } from '../services/native';

/**
 * What follows from the window being in front, or not: the background music,
 * the decorative loops, and the clock the desktop side is given.
 *
 * Returns whether the window is the one in front.
 */
export function useWindowPresence(settings: Settings | null): boolean {
  const [focused, setFocused] = useState(true);

  /**
   * The background sound, which plays unless somebody has asked it not to.
   *
   * Starting it is all this does. A webview that has not been touched yet
   * refuses to play audio, so `start` quietly waits for the first click and
   * begins then, and nothing here has to know about that.
   */
  useEffect(() => {
    const sound = settings?.sound;
    if (sound?.enabled === false) {
      ambient.stop();
      return;
    }
    // A library with no sound settings at all is the usual case, and it means
    // "nobody has said anything", not "somebody said no".
    ambient.start(sound?.volume ?? 0.35, sound?.file || null);
    ambient.setFocused(document.hasFocus(), sound?.unfocused === true);
  }, [settings?.sound?.enabled, settings?.sound?.volume, settings?.sound?.unfocused, settings?.sound?.file]);

  /**
   * Stop the decorative loops whenever something else has the window.
   *
   * The logo, the stars and the now-playing dot are transforms and opacity, so
   * they look cheap, but each one asks Chromium to keep producing frames for as
   * long as it runs. A game in front is exactly when that budget is wanted
   * elsewhere. Coming back is instant: nothing was moved, only paused.
   */
  useEffect(() => {
    // Linux WebKit reports a blur before the window has ever been focused.
    // Honouring that leaves the mark still for the whole session. A blur only
    // counts after a real focus, which is also when a game has taken the window.
    const linux = /linux|x11/i.test(navigator.userAgent);
    let sawFocus = !linux && document.hasFocus();
    const sync = () => {
      const next = document.hasFocus() && !document.hidden;
      if (linux && !sawFocus) {
        if (next) sawFocus = true;
        else return;
      }
      setFocused(document.hasFocus() && !document.hidden);
    };
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  /**
   * Whether the window is being looked at, so the music can step aside.
   *
   * The listener is what makes the setting mean something while the app is
   * open: click away to a game and the music sinks under it, click back and it
   * returns.
   */
  useEffect(() => {
    if (settings?.sound?.enabled === false) return;
    const look = () => ambient.setFocused(document.hasFocus(), settings?.sound?.unfocused === true);
    window.addEventListener('focus', look);
    window.addEventListener('blur', look);
    return () => {
      window.removeEventListener('focus', look);
      window.removeEventListener('blur', look);
    };
  }, [settings?.sound?.enabled, settings?.sound?.unfocused]);

  // Linux WebKit keeps blurring and spinning forever if we leave those styles
  // on, and the cost grows the longer the window is open. The class is the
  // switch that turns them off. The window also starts treated as focused
  // until a real blur, because WebKit often reports the opposite at startup
  // and then the pad never starts.
  useEffect(() => {
    if (!isNative()) return;
    const platform = navigator.userAgent.toLowerCase();
    if (!platform.includes('linux') && !platform.includes('x11')) return;
    document.documentElement.classList.add('orbit-linux');
    return () => document.documentElement.classList.remove('orbit-linux');
  }, []);

  /**
   * Tell the desktop side what time it is here.
   *
   * A capture taken by a keyboard shortcut is named there, not here: with a
   * game in front this window is minimised, and a minimised web view is exactly
   * the thing that does not run. Rust has no time zone of its own, so it is
   * given this one, once - and again whenever the window comes back, because a
   * laptop can be carried across one.
   */
  useEffect(() => {
    if (!isNative()) return;
    const report = () => void setClockOffset(new Date().getTimezoneOffset()).catch(() => undefined);
    report();
    document.addEventListener('visibilitychange', report);
    return () => document.removeEventListener('visibilitychange', report);
  }, []);

  return focused;
}
