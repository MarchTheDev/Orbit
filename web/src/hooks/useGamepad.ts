import { useEffect, useRef } from 'react';
import {
  directionsHeld,
  heldDirection,
  journalMove,
  mayHandleGamepadInput,
  padEdgesWhenOwned,
  releaseRest,
  withoutRest,
  type HeldDirs,
  type JournalZone,
  type PadAction,
  type PadSnapshot,
} from '../utils/gamepad';
import type { PadMap } from '../utils/padMap';
import { focusables, nearest, visible, type Direction } from '../utils/spatialFocus';

interface NativePad {
  connected: boolean;
  buttons: boolean[];
  axes: number[];
}

function snapshot(pad: Gamepad): PadSnapshot {
  return {
    buttons: pad.buttons.map((button) => button.pressed),
    axes: Array.from(pad.axes),
  };
}

function inSidebar(el: HTMLElement): boolean {
  return el.closest('.orbit-sidebar') !== null;
}

/**
 * Whether a push in this direction may leave the page for the sidebar.
 *
 * It is on the left, so left reaches it. In a narrow window it is a strip along
 * the top instead, and up reaches it from the top of the page.
 */
function sidebarAllowed(from: HTMLElement, direction: Direction): boolean {
  if (inSidebar(from) || direction === 'left') return true;
  if (direction !== 'up') return false;
  const bar = document.querySelector('.orbit-sidebar')?.getBoundingClientRect();
  return !!bar && bar.width > bar.height && from.getBoundingClientRect().top - bar.bottom < 140;
}

function neighbor(from: HTMLElement, direction: Direction, root?: HTMLElement | null): HTMLElement | null {
  const allowSidebar = !root && sidebarAllowed(from, direction);
  return nearest(from, direction, focusables(root ?? document).filter((el) => root || allowSidebar || !inSidebar(el)));
}

function zoneRoot(name: string): HTMLElement | null {
  const root = document.querySelector(`[data-orbit-pad-zone="${name}"]`);
  return root instanceof HTMLElement ? root : null;
}

function zoneName(el: HTMLElement): JournalZone | null {
  if (el.hasAttribute('data-orbit-journal-game')) return 'journal-game';
  const name = el.closest('[data-orbit-pad-zone]')?.getAttribute('data-orbit-pad-zone');
  if (name === 'journal-logs' || name === 'journal-notes') return name;
  return null;
}

function firstInZone(name: string): HTMLElement | null {
  const root = zoneRoot(name);
  if (!root) return null;
  const entry = root.querySelector('[data-orbit-pad="journal-entry"]');
  if (entry instanceof HTMLElement && visible(entry)) return entry;
  return focusables().find((el) => root.contains(el)) ?? null;
}

function lastInZone(name: string): HTMLElement | null {
  const root = zoneRoot(name);
  if (!root) return null;
  const entries = Array.from(root.querySelectorAll<HTMLElement>('[data-orbit-pad="journal-entry"]')).filter(visible);
  if (entries.length > 0) return entries[entries.length - 1];
  const items = focusables().filter((el) => root.contains(el));
  return items[items.length - 1] ?? null;
}

function selectedJournalGame(): HTMLElement | null {
  const id = zoneRoot('journal-logs')?.getAttribute('data-orbit-pad-game');
  if (!id || typeof CSS === 'undefined' || !CSS.escape) return null;
  const el = document.querySelector(`[data-orbit-journal-game="${CSS.escape(id)}"]`);
  return el instanceof HTMLElement && visible(el) ? el : null;
}

function journalTarget(current: HTMLElement, direction: Direction): HTMLElement | null {
  const zone = zoneName(current);
  if (!zone) return null;
  const root = zone === 'journal-game' ? null : zoneRoot(zone);
  const inside = root ? neighbor(current, direction, root) : null;
  const hop = journalMove(zone, direction, inside !== null);
  if (hop === 'inside') return inside;
  if (hop === 'logs') return firstInZone('journal-logs') ?? firstInZone('journal-notes');
  if (hop === 'logs-last') return lastInZone('journal-logs') ?? firstInZone('journal-logs');
  if (hop === 'notes') return firstInZone('journal-notes');
  if (hop === 'game') return selectedJournalGame();
  if (hop === 'stay') return current;
  return null;
}

/** The ring follows the pad, not whatever the mouse last clicked. */
export function markPadFocus(el: HTMLElement | null) {
  document.querySelectorAll('.orbit-pad-focus').forEach((node) => {
    if (node !== el) node.classList.remove('orbit-pad-focus');
  });
  el?.classList.add('orbit-pad-focus');
}

function focusFromPad(el: HTMLElement) {
  document.documentElement.classList.add('orbit-pad');
  markPadFocus(el);
  if (document.activeElement !== el) el.focus();
}

const ARROW = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
} as const;

/** A dialog over TV mode, which the pad then walks instead of the hub. */
function dialogOverTv(): HTMLElement | null {
  const open = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter((el) => !el.closest('[data-orbit-tv]'));
  return open[open.length - 1] ?? null;
}

/**
 * In TV mode a direction is a key press, so the pad and the keyboard take the
 * same path through the hub. A dialog opened from it has no such keys and is
 * walked like any other page.
 */
function move(direction: Direction) {
  const dialog = document.querySelector('[data-orbit-tv]') ? dialogOverTv() : null;
  if (!dialog && document.querySelector('[data-orbit-tv]')) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ARROW[direction], bubbles: true, cancelable: true }));
    return;
  }
  const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const list = focusables(dialog ?? document);
  if (list.length === 0) return;
  if (!current || !list.includes(current)) {
    focusFromPad(list.find((el) => !inSidebar(el)) ?? list[0]);
    return;
  }
  focusFromPad(journalTarget(current, direction) ?? neighbor(current, direction, dialog) ?? current);
}

let padActivateAt = 0;
let overlayOpen = false;

/** A confirm press on a game, recent enough that the details drawer should land on Play. */
export function padJustActivated(withinMs = 800): boolean {
  return padActivateAt > 0 && performance.now() - padActivateAt <= withinMs;
}

function activate() {
  const current = document.activeElement;
  if (!(current instanceof HTMLElement)) return;
  // Marked as a pad press, so the page that opens can put the ring on Play.
  if (current.matches('[data-orbit-pad="tile"]')) {
    padActivateAt = performance.now();
  }
  current.click();
}

function back() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  window.dispatchEvent(new CustomEvent('orbit-pad-back'));
}

function page(direction: 'left' | 'right') {
  window.dispatchEvent(new CustomEvent('orbit-pad-page', { detail: direction }));
}

/** Which buttons are down, for the page that draws them. */
function tellButtons(pad: PadSnapshot) {
  const held = pad.buttons.flatMap((down, index) => (down ? [index] : []));
  window.dispatchEvent(new CustomEvent('orbit-pad-buttons', { detail: held }));
}

/** Pixels per second from a stick axis. A light tilt stays slow; full tilt moves. */
function stickSpeed(value: number): number {
  const dead = 0.12;
  const abs = Math.abs(value);
  if (abs <= dead) return 0;
  const span = Math.min(1, (abs - dead) / (1 - dead));
  return Math.sign(value) * span * span * 780;
}

function scrollByStick(pad: PadSnapshot, dt: number) {
  const x = stickSpeed(pad.axes[2] ?? 0);
  const y = stickSpeed(pad.axes[3] ?? 0);
  if (x === 0 && y === 0) return;
  const scroller = document.querySelector('.orbit-scroll');
  if (!(scroller instanceof HTMLElement)) return;
  scroller.scrollBy({ left: x * dt, top: y * dt });
}

function act(action: PadAction) {
  if (action === 'activate') activate();
  else if (action === 'back') back();
  else if (action === 'page-left') page('left');
  else if (action === 'page-right') page('right');
  else if (action === 'up' || action === 'down' || action === 'left' || action === 'right') move(action);
  // The rest are for whichever page is open to answer.
  else window.dispatchEvent(new CustomEvent(`orbit-pad-${action}`));
}

function ensureFocus() {
  const current = document.activeElement;
  if (current instanceof HTMLElement && current !== document.body && focusables().includes(current)) {
    markPadFocus(current);
    return;
  }
  // In the hub the rail decides where the ring starts; picking the first
  // control in document order would drop it on the clock's neighbours instead.
  if (document.querySelector('[data-orbit-tv]')) return;
  const all = focusables();
  const first = all.find((el) => !inSidebar(el)) ?? all[0];
  if (first) focusFromPad(first);
}

/**
 * Drive the window from a controller, and only while one is connected.
 *
 * A loop that ran with no pad attached would be the same always-on work the
 * Linux slowdown came from. The browser event starts it where that event
 * exists. On Linux that event, and `getGamepads` itself, can freeze the
 * window the moment a controller is plugged in, so only the desktop reader
 * is used there.
 */
export function useGamepad(map: PadMap) {
  const buttons = useRef(map);
  buttons.current = map;
  useEffect(() => {
    let timer = 0;
    let previous: PadSnapshot | null = null;
    let heldFor = 0;
    let native: PadSnapshot | null = null;
    let nativeOn = false;
    let alive = true;
    let lastNative = 0;
    let latest: PadSnapshot | null = null;
    let frame = 0;
    let lastScroll = 0;
    let scrolling = false;
    let restReady = false;
    let restHold: HeldDirs = { up: false, down: false, left: false, right: false };
    const pump = (time: number) => {
      if (!scrolling) return;
      frame = window.requestAnimationFrame(pump);
      if (!ownsPad()) {
        lastScroll = 0;
        return;
      }
      if (!latest) return;
      const dt = lastScroll ? Math.min(0.05, (time - lastScroll) / 1000) : 0.016;
      lastScroll = time;
      scrollByStick(latest, dt);
    };
    const startScroll = () => {
      if (scrolling) return;
      scrolling = true;
      lastScroll = 0;
      frame = window.requestAnimationFrame(pump);
    };
    const stopScroll = () => {
      scrolling = false;
      window.cancelAnimationFrame(frame);
      frame = 0;
      lastScroll = 0;
    };
    const linux = /linux|x11/i.test(navigator.userAgent);
    const ownsPad = () => mayHandleGamepadInput(
      overlayOpen,
      document.visibilityState === 'visible',
      document.hasFocus(),
    );
    let padOwnedLast = ownsPad();
    const webPadSnapshot = (): PadSnapshot | null => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((item) => item && item.connected) ?? null;
      return pad ? snapshot(pad) : null;
    };
    const resetUnowned = (now: PadSnapshot | null) => {
      // Keep a quiet baseline while a game or another window owns the pad.
      // That way a held Start button cannot become a new Play press on refocus.
      latest = now;
      previous = now;
      heldFor = 0;
      restReady = now !== null;
      restHold = now ? directionsHeld(now) : { up: false, down: false, left: false, right: false };
    };

    const apply = (now: PadSnapshot) => {
      // The overlay has its own input path. Start+Select is its shortcut, not
      // Play. The main window also stays silent unless it is visible and focused.
      if (!ownsPad() || (now.buttons[8] === true && now.buttons[9] === true)) {
        resetUnowned(now);
        return;
      }
      const heldNow = directionsHeld(now);
      // The first snapshot is the device at rest. A stick already at the rail
      // is the same reading as holding up, and repeating it pulls every move
      // back to the top. It starts counting only after it has been let go.
      restHold = restReady ? releaseRest(restHold, heldNow) : heldNow;
      restReady = true;
      const edges = withoutRest(padEdgesWhenOwned(ownsPad(), previous, now, buttons.current), restHold);
      if (now.buttons.some((down, index) => down !== (previous?.buttons[index] === true))) tellButtons(now);
      previous = now;
      if (edges.length === 0) return;
      document.documentElement.classList.add('orbit-pad');
      ensureFocus();
      for (const action of edges) {
        act(action);
        heldFor = 0;
      }
      const current = document.activeElement;
      if (current instanceof HTMLElement && current !== document.body) markPadFocus(current);
    };
    const tick = () => {
      if (!ownsPad()) {
        padOwnedLast = false;
        // Do not poll the browser's Gamepad API while a game owns the window.
        // Its current reading is sampled once on refocus, as a quiet baseline.
        const current = nativeOn && native ? native : linux ? null : previous;
        resetUnowned(current);
        return;
      }
      if (!padOwnedLast) {
        padOwnedLast = true;
        const current = nativeOn && native ? native : linux ? null : webPadSnapshot();
        resetUnowned(current);
        return;
      }
      if (nativeOn && native) {
        latest = native;
        const held = heldDirection(native, restHold);
        if (held) {
          heldFor += 1;
          if (heldFor === 10 || (heldFor > 10 && heldFor % 4 === 0)) move(held);
        } else {
          heldFor = 0;
        }
        return;
      }
      // WebKit's gamepad API can block the UI thread when a pad appears.
      if (linux) return;
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((item) => item && item.connected) ?? null;
      if (!pad) {
        previous = null;
        restReady = false;
        restHold = { up: false, down: false, left: false, right: false };
        return;
      }
      const now = snapshot(pad);
      latest = now;
      apply(now);
      const held = heldDirection(now, restHold);
      if (held) {
        heldFor += 1;
        if (heldFor === 10 || (heldFor > 10 && heldFor % 4 === 0)) move(held);
      } else {
        heldFor = 0;
      }
    };
    const start = () => {
      if (timer) return;
      padOwnedLast = ownsPad();
      // A device that only looks connected must not paint the ring. The ring
      // is added when a press actually moves focus.
      startScroll();
      timer = window.setInterval(tick, 50);
    };
    const webConnected = () => Array.from(navigator.getGamepads?.() ?? []).some((item) => item && item.connected);
    const stop = () => {
      if (nativeOn || (!linux && webConnected())) return;
      window.clearInterval(timer);
      timer = 0;
      previous = null;
      heldFor = 0;
      latest = null;
      restReady = false;
      restHold = { up: false, down: false, left: false, right: false };
      stopScroll();
      document.documentElement.classList.remove('orbit-pad');
      document.querySelectorAll('.orbit-pad-focus').forEach((node) => node.classList.remove('orbit-pad-focus'));
    };
    if (!linux) {
      window.addEventListener('gamepadconnected', start);
      window.addEventListener('gamepaddisconnected', stop);
      if (webConnected()) start();
    }
    const eventApi = window.__TAURI__?.event;
    let stopOverlay = () => {};
    if (eventApi) {
      void eventApi.listen('overlay-visible', (event) => {
        overlayOpen = event.payload === true || event.payload === 'true';
        if (overlayOpen) {
          document.querySelectorAll('.orbit-pad-focus').forEach((node) => node.classList.remove('orbit-pad-focus'));
        }
      }).then((unlisten) => {
        if (alive) stopOverlay = unlisten;
        else unlisten();
      }).catch(() => undefined);
    }
    // A click is the mouse. It must not keep the controller ring on the control
    // it focused, and it must not grow one around the thing under the pointer.
    const clearPadRing = () => {
      document.querySelectorAll('.orbit-pad-focus').forEach((node) => node.classList.remove('orbit-pad-focus'));
    };
    window.addEventListener('pointerdown', clearPadRing, true);

    const onNative = (payload: NativePad | null) => {
      if (!payload?.connected) {
        if (!nativeOn) return;
        nativeOn = false;
        native = null;
        stop();
        return;
      }
      const buttons = payload.buttons ?? [];
      // A mis-read device looks like every button going down at once. That
      // is not a press, and acting on it is what made the window unusable.
      if (buttons.filter(Boolean).length > 4) return;
      const stamp = Date.now();
      const buttonEdge = !nativeOn || buttons.some((down, index) => down !== (native?.buttons[index] === true));
      // Stick reports can wait. A button cannot, or the press that arrived
      // with a stick report is thrown away and the pad feels dead.
      if (!buttonEdge && stamp - lastNative < 40) return;
      lastNative = stamp;
      const now = { buttons, axes: payload.axes ?? [] };
      latest = now;
      if (!nativeOn) {
        nativeOn = true;
        native = now;
        // A face button already down still counts: it may have landed before
        // this listener existed. A direction already held is the device at
        // rest, and apply() does not treat that as a push.
        previous = { buttons: buttons.map(() => false), axes: (payload.axes ?? []).map(() => 0) };
        start();
        apply(now);
        return;
      }
      native = now;
      apply(now);
      if (!timer) start();
    };

    // Linux asks. The event is the path that never arrived, and applying both
    // would press a button twice. Windows keeps the browser gamepad.
    let pullTimer = 0;
    if (linux) {
      const pull = () => {
        const core = window.__TAURI__?.core;
        if (!core || !alive) return;
        void core.invoke<NativePad>('gamepad_poll').then((payload) => {
          if (alive) onNative(payload);
        }).catch(() => {});
      };
      pull();
      pullTimer = window.setInterval(pull, 50);
    }

    return () => {
      alive = false;
      stopOverlay();
      window.clearInterval(pullTimer);
      window.removeEventListener('pointerdown', clearPadRing, true);
      if (!linux) {
        window.removeEventListener('gamepadconnected', start);
        window.removeEventListener('gamepaddisconnected', stop);
      }
      window.clearInterval(timer);
      stopScroll();
      document.documentElement.classList.remove('orbit-pad');
      document.querySelectorAll('.orbit-pad-focus').forEach((node) => node.classList.remove('orbit-pad-focus'));
    };
  }, []);
}
