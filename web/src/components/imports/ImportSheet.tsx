import type { ReactNode } from 'react';
import { isNative } from '../../services/native';
import { pickFolder } from '../../services/desktop';
import { Modal } from '../ui/Modal';
import { SearchField } from '../ui/SearchField';

const games = (count: number) => (count === 1 ? 'game' : 'games');

/** The window every import shares: a list in the middle, and what was ticked below it. */
export function ImportSheet({ title, subtitle, chosen, total, size, saving, onAdd, onClose, children }: {
  title: string;
  subtitle: string;
  /** How many are ticked, out of the ones that can be. */
  chosen: number;
  total: number;
  /** What the ticked games take on disk, already written out. */
  size?: string;
  saving: boolean;
  onAdd: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      size="xl"
      onClose={onClose}
      footer={
        <div className="orbit-edit-footer">
          <span className="orbit-setnote mr-auto">
            {total > 0 && `${chosen} of ${total} selected`}
            {chosen > 0 && size && `, ${size}`}
          </span>
          <button type="button" className="orbit-btn-plain" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="orbit-play is-small" onClick={onAdd} disabled={chosen === 0 || saving}>
            {saving ? 'Adding' : chosen > 0 ? `Add ${chosen} ${games(chosen)}` : 'Add games'}
          </button>
        </div>
      }
    >
      <div className="orbit-import">{children}</div>
    </Modal>
  );
}

/**
 * Finding a game in the list, and ticking all of it.
 *
 * Select all follows the filter rather than the whole list, because adding two
 * hundred games that a search was hiding is the accident to avoid.
 */
export function ImportTools({ filter, onFilter, inView, allChosen, onToggleAll, busy, onScan }: {
  filter: string;
  onFilter: (value: string) => void;
  /** How many of the games on screen can be ticked. */
  inView: number;
  allChosen: boolean;
  onToggleAll: () => void;
  busy: boolean;
  onScan: () => void;
}) {
  return (
    <div className="orbit-inline">
      <SearchField value={filter} onChange={onFilter} placeholder="Find in this list" className="flex-1" inputWrapperClassName="w-full max-w-80" inputClassName="w-full" />
      <button type="button" className="orbit-btn-plain" onClick={onToggleAll} disabled={inView === 0} aria-label={allChosen ? 'Deselect all' : 'Select all'}>
        {allChosen ? 'Select none' : inView > 0 ? `Select all ${inView}` : 'Select all'}
      </button>
      <button type="button" className="orbit-btn-solid" onClick={onScan} disabled={busy || !isNative()}>
        {busy ? 'Looking' : 'Look again'}
      </button>
    </div>
  );
}

/** Where a launcher is installed, for the ones Orbit cannot find by itself. */
export function ImportPath({ label, prompt, value, onChange }: {
  label: string;
  /** The title of the folder picker. */
  prompt: string;
  value?: string;
  onChange: (path: string) => void;
}) {
  return (
    <label className="orbit-field">
      <span>{label}</span>
      <span className="orbit-inline">
        <input className="orbit-input" value={value ?? ''} onChange={(event) => onChange(event.target.value)} placeholder="Found automatically" spellCheck={false} />
        {isNative() && (
          <button
            type="button"
            className="orbit-btn-solid"
            onClick={() => void pickFolder(prompt, value || undefined).then((picked) => picked && onChange(picked))}
          >
            Browse
          </button>
        )}
      </span>
    </label>
  );
}

/** Shown in a browser, where there is no computer to look through. */
export function DesktopOnly() {
  return isNative() ? null : <p className="orbit-setnote">Finding games needs the desktop app.</p>;
}
