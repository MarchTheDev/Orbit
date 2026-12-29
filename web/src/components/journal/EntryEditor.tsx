import { useEffect, useState, type FormEvent } from 'react';
import type { GameLog } from '../../types';
import { fromLocalInput, parseDuration, shortDuration, toLocalInput } from '../../utils/format';
import { DateTimePicker } from '../ui/DateTimePicker';

/** What people actually write down, one press away. */
const COMMON = ['Finished main story', 'Finished the DLC', '100% complete', 'Replay'];

export interface EntryText {
  at: number;
  secs: number;
  note: string;
  details: string;
}

/** Writing or correcting an entry. Only the day has to be there. */
export function EntryEditor({
  entry,
  onSave,
  onCancel,
  onDirty,
}: {
  entry?: GameLog;
  onSave: (entry: EntryText) => Promise<void>;
  onCancel: () => void;
  /** Whether there is anything here that would be lost. */
  onDirty: (dirty: boolean) => void;
}) {
  const [first] = useState(() => ({
    at: entry && entry.at > 0 ? toLocalInput(entry.at) : '',
    time: entry && entry.secs > 0 ? shortDuration(entry.secs) : '',
    note: entry?.note ?? '',
    details: entry?.details ?? '',
  }));
  const [text, setText] = useState(first);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const change = (patch: Partial<typeof first>) => setText((current) => ({ ...current, ...patch }));

  const dirty = (Object.keys(first) as (keyof typeof first)[]).some((key) => text[key] !== first[key]);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const at = text.at.trim() ? fromLocalInput(text.at) : null;
    if (at === null) return setError('Choose the day this happened.');
    const secs = text.time.trim() ? parseDuration(text.time) : 0;
    if (secs === null) return setError('That is not a length of time. Try 10h, 45m or 90, or leave it empty.');
    setSaving(true);
    try {
      await onSave({ at, secs, note: text.note.trim(), details: text.details.trim() });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  };

  return (
    <form
      className="orbit-entryform"
      onSubmit={save}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <label className="orbit-field">
        <span>What happened</span>
        <input className="orbit-input" autoFocus value={text.note} onChange={(event) => change({ note: event.target.value })} placeholder="Reached the city, beat the second boss" />
      </label>
      {!entry && !text.note && (
        <div className="orbit-entryform-common">
          {COMMON.map((note) => <button key={note} type="button" className="orbit-btn-solid" onClick={() => change({ note })}>{note}</button>)}
        </div>
      )}
      <label className="orbit-field">
        <span>Anything more</span>
        <textarea className="orbit-input" rows={3} value={text.details} onChange={(event) => change({ details: event.target.value })} placeholder="Builds, thoughts on the story, what to try next" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="orbit-field">
          <span>Day, and the time if you like</span>
          <DateTimePicker value={text.at} onChange={(at) => change({ at })} placeholder="Choose a day" title="Choose the day; the time is optional" optionalTime clearable />
        </label>
        <label className="orbit-field">
          <span>Hours in, if you like</span>
          <input className="orbit-input" value={text.time} onChange={(event) => change({ time: event.target.value })} placeholder="10h, 45m" spellCheck={false} />
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="orbit-btn-plain" onClick={onCancel}>Cancel</button>
        <button type="submit" className="orbit-btn-solid" disabled={saving}>{saving ? 'Saving' : 'Save entry'}</button>
      </div>
    </form>
  );
}
