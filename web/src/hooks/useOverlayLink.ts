import { useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import type { ActiveSession, Settings } from '../types';
import {
  isNative, liveStatsSuspect, overlayConfigure, overlayFps, overlayPlaying, overlayQuality, overlayShowPins,
} from '../services/native';
import { announce as toast, say } from '../utils/toast';

/** Keeps the game overlay and the main window in step with each other. */
export function useOverlayLink({
  overlayAvailable,
  settings,
  setSettings,
  booted,
  session,
  openSettings,
}: {
  /** False where Orbit has no overlay to talk to. */
  overlayAvailable: boolean;
  settings: Settings | null;
  setSettings: (patch: (current: Settings) => Partial<Settings>) => void;
  booted: boolean;
  session: ActiveSession | null;
  openSettings: (section?: string) => void;
}) {
  useEffect(() => {
    if (!isNative() || !overlayAvailable || !settings) return;
    const overlay = settings.overlay;
    void overlayConfigure({
      enabled: overlay?.enabled !== false,
      replay: overlay?.replay !== false,
      seconds: overlay?.seconds ?? 30,
      lengths: overlay?.lengths ?? [],
      quality: overlayQuality(overlay?.quality),
      fps: overlayFps(overlay?.fps),
      ffmpeg: overlay?.ffmpeg ?? '',
      screenshotDirectory: overlay?.screenshotDirectory ?? '',
      recordingDirectory: overlay?.recordingDirectory ?? '',
      replayDirectory: overlay?.replayDirectory ?? '',
      gameOnly: overlay?.gameOnly === true,
      captureShortcutsOutsideOverlay: overlay?.captureShortcutsOutsideOverlay === true,
    });
  }, [settings]);

  const pinsShown = useRef(false);
  useEffect(() => {
    if (!booted || !isNative() || !overlayAvailable || !settings) return;
    if (settings.overlay?.enabled === false) {
      pinsShown.current = false;
      return;
    }
    if (pinsShown.current) return;
    pinsShown.current = true;
    const layout = settings.overlay?.layout;
    if (layout && Object.values(layout).some((box) => box?.pinned)) void overlayShowPins();
  }, [booted, settings]);

  // The panel's FPS and performance readings are the one part of it that
  // reaches into the desktop, and a run that ended while they were reading
  // leaves a note behind. Turn them off rather than open a panel that goes
  // away again, and say why so the switch can be found.
  const statsChecked = useRef(false);
  useEffect(() => {
    if (!isNative() || !overlayAvailable || !booted || !settings || statsChecked.current) return;
    statsChecked.current = true;
    if (settings.overlay?.liveStats === false) return;
    void liveStatsSuspect().then((suspected) => {
      if (!suspected) return;
      console.warn('orbit: live stats are off; the last run ended while the panel was reading them');
      setSettings((current) => ({ overlay: { ...current.overlay, liveStats: false } }));
      toast({
        text: 'Live stats are off: reading them is what closed the overlay last time. Turn them back on in Settings, Overlay.',
        tone: 'error',
      });
    }).catch(() => undefined);
  }, [booted, settings, setSettings]);

  useEffect(() => {
    if (!isNative() || !overlayAvailable || !session || session.manual) return;
    void overlayPlaying(session.gameTitle);
  }, [session]);

  useEffect(() => {
    if (!isNative() || !overlayAvailable) return;
    const stops = [
      listen<Partial<NonNullable<Settings['overlay']>>>('overlay-settings', (event) => {
        setSettings((current) => ({ overlay: { ...current.overlay, ...event.payload } }));
      }),
      // The panel speaks through this when it cannot speak for itself: it is
      // the very window that is going away, so the words have to land here.
      listen<string>('overlay-toast', (event) => {
        if (typeof event.payload === 'string' && event.payload) say(event.payload, 'error');
      }),
      // The panel was drawn over by the game itself, so the words land here,
      // where the player will be as soon as the game lets go.
      listen<string>('overlay-covered', () => {
        toast({
          text: "The game is drawn over Orbit's overlay. Switch the game to borderless windowed fullscreen, then use your overlay shortcut again.",
          tone: 'error',
        });
      }),
      listen('overlay-open-settings', () => openSettings('orbit-overlay')),
    ];
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, [openSettings, overlayAvailable, setSettings]);
}
