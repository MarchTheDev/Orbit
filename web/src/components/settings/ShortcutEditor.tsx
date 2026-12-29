import { Fragment, useEffect, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import type { OverlayShortcuts, PadChord } from '../../types';
import {
  CAPTURE_ACTIONS,
  DEFAULT_SHORTCUTS,
  PAD_BUTTONS,
  keyLabel,
  normalizeShortcuts,
  padChordLabel,
  shortcutFromEvent,
} from '../../utils/shortcuts';
import { overlayRefusedShortcuts } from '../../services/native';
import { Select } from '../ui/Select';

/**
 * The capture shortcuts, the way a game offers them.
 *
 * Two answers for the same three actions: what to press on a controller, and
 * what to press on a keyboard. They are shown side by side because they are the
 * same three things - a player looking for "how do I take a screenshot" wants
 * both, not two pages.
 *
 * The controller side is chosen from the pad's own buttons rather than by
 * pressing one, because the page cannot read a controller on every desktop
 * Orbit runs on: on Linux the pad is read by the desktop side, and asking the
 * web view for it there is what used to freeze the window. Choosing from a list
 * works everywhere, including with no controller plugged in.
 *
 * The keyboard side is recorded: press it and it becomes the shortcut, which is
 * the only way to be sure it is a combination the system will actually deliver.
 */
export function ShortcutEditor({
  value,
  onChange,
  openShortcut = 'Alt+X',
  onOpenShortcutChange,
}: {
  value: OverlayShortcuts | undefined;
  onChange: (next: OverlayShortcuts, resetOpenShortcut?: string) => void;
  openShortcut?: string;
  onOpenShortcutChange?: (next: string) => void;
}) {
  // Keep the open binding controlled by Settings. A second local copy could
  // drift from saved state on a later capture or reset.
  const [shortcuts, setShortcuts] = useState(() => normalizeShortcuts(value));
  useEffect(() => setShortcuts(normalizeShortcuts(value)), [value]);
  /** The action whose controller chord is open for choosing. */
  const [open, setOpen] = useState<string | null>(null);
  /** The action whose keyboard shortcut is being recorded. */
  const [listening, setListening] = useState<string | null>(null);
  /**
   * The combinations the system would not give Orbit.
   *
   * Registration happens on the desktop side when the settings are written, so
   * the answer is asked for again a moment after a change - asking straight
   * away would read the answer to the last one.
   */
  const [refused, setRefused] = useState<string[]>([]);
  useEffect(() => {
    const check = () => void overlayRefusedShortcuts().then(setRefused).catch(() => undefined);
    const timer = window.setTimeout(check, 400);
    return () => window.clearTimeout(timer);
  }, [value]);

  const setChord = (action: keyof OverlayShortcuts['pad'], next: PadChord) => {
    const updated = { ...shortcuts, pad: { ...shortcuts.pad, [action]: next } };
    setShortcuts(updated);
    onChange(updated);
  };
  const setKey = (action: keyof OverlayShortcuts['keys'], next: string) => {
    const updated = { ...shortcuts, keys: { ...shortcuts.keys, [action]: next } };
    setShortcuts(updated);
    onChange(updated);
  };

  // The recorded combination. On the window rather than the button, because the
  // focus is wherever the player left it and the press is the thing being read.
  const listeningRef = useRef(listening);
  listeningRef.current = listening;
  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setListening(null);
        return;
      }
      // Backspace clears rather than binding a key that deletes: a shortcut
      // that cannot be pressed on its own is not a shortcut.
      if (event.key === 'Backspace' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        if (listeningRef.current === 'toggle') {
          onOpenShortcutChange?.('');
        } else setKey(listeningRef.current as keyof OverlayShortcuts['keys'], '');
        setListening(null);
        return;
      }
      const combo = shortcutFromEvent(event);
      if (!combo) return;
      if (listeningRef.current === 'toggle') {
        onOpenShortcutChange?.(combo);
      } else setKey(listeningRef.current as keyof OverlayShortcuts['keys'], combo);
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, onOpenShortcutChange]);

  const reset = () => {
    const defaults = normalizeShortcuts(DEFAULT_SHORTCUTS);
    setShortcuts(defaults);
    // Reset both shortcut groups in one settings write. Two queued patches built
    // from the same old overlay object could otherwise overwrite one another.
    onChange(defaults, 'Alt+X');
  };

  /** A key box: press it, then press the keys. */
  const keyButton = (id: string, name: string, keys: string) => {
    const recording = listening === id;
    return (
      <button
        type="button"
        className="orbit-keybox"
        aria-pressed={recording}
        aria-label={`${name}, keyboard shortcut: ${keyLabel(keys)}`}
        onClick={() => setListening(recording ? null : id)}
      >
        <Keyboard aria-hidden />
        {recording ? 'Press a key' : keyLabel(keys)}
      </button>
    );
  };

  return (
    <div className="orbit-shortcuts">
      <div className="orbit-shortcuts-row is-head" aria-hidden>
        <span />
        <span>Controller</span>
        <span>Keyboard</span>
      </div>
      <div className="orbit-shortcuts-row">
        <div><p>Open and close the overlay</p></div>
        <span className="orbit-keybox is-fixed">Start + Select</span>
        {keyButton('toggle', 'Open and close the overlay', openShortcut)}
      </div>
      {CAPTURE_ACTIONS.map((action) => {
        const chord = shortcuts.pad[action.id];
        const chosen = open === action.id;
        return (
          <Fragment key={action.id}>
            <div className="orbit-shortcuts-row">
              <div>
                <p>{action.label}</p>
                <small>{action.hint}</small>
              </div>
              <button
                type="button"
                className="orbit-keybox"
                aria-expanded={chosen}
                aria-label={`${action.label}, controller shortcut: ${padChordLabel(chord)}`}
                onClick={() => setOpen(chosen ? null : action.id)}
              >
                {padChordLabel(chord)}
              </button>
              {keyButton(action.id, action.label, shortcuts.keys[action.id])}
            </div>
            {chosen && (
              <div className="orbit-shortcuts-chord">
                <label>
                  <span>Hold</span>
                  <Select
                    value={chord.hold === null ? 'none' : String(chord.hold)}
                    onChange={(next) => setChord(action.id, { hold: next === 'none' ? null : Number(next), button: chord.button })}
                    options={[
                      { value: 'none', label: 'Nothing' },
                      ...PAD_BUTTONS.filter((button) => button.index !== chord.button).map((button) => ({ value: String(button.index), label: button.label })),
                    ]}
                    ariaLabel={`${action.label}: the button held first`}
                  />
                </label>
                <label>
                  <span>Then press</span>
                  <Select
                    value={String(chord.button)}
                    onChange={(next) => setChord(action.id, { hold: chord.hold, button: Number(next) })}
                    options={PAD_BUTTONS.filter((button) => button.index !== chord.hold).map((button) => ({ value: String(button.index), label: button.label }))}
                    ariaLabel={`${action.label}: the button that completes it`}
                  />
                </label>
                <button type="button" className="orbit-btn-plain" onClick={() => setOpen(null)}>Done</button>
              </div>
            )}
          </Fragment>
        );
      })}
      {refused.length > 0 && (
        <p className="orbit-setproblem">
          {refused.join(' ')} Orbit could not take it, so that shortcut will not work until it is changed or the other program is closed.
        </p>
      )}
      <p className="orbit-setnote">
        While recording, Backspace clears a key and Escape leaves it as it was.
        <button type="button" className="orbit-btn-plain" onClick={reset}>Reset all shortcuts</button>
      </p>
    </div>
  );
}
