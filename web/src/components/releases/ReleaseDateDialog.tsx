import { useState } from 'react';
import type { Game, MetaData } from '../../types';
import { patchMeta } from '../../utils/planning';
import { parseGameRelease } from '../../utils/releaseCalendar';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Popover';

type Known = 'day' | 'roughly' | 'out';
const KNOWN: { value: Known; label: string }[] = [
  { value: 'day', label: 'Exact day' },
  { value: 'roughly', label: 'Only roughly' },
  { value: 'out', label: 'Already out' },
];

/** The next few answers a store tends to give when it has no day yet. */
function guesses(now = new Date()): string[] {
  const quarters = [1, 2].map((ahead) => {
    const start = new Date(now.getFullYear(), now.getMonth() + ahead * 3, 1);
    return `Q${Math.floor(start.getMonth() / 3) + 1} ${start.getFullYear()}`;
  });
  return ['Coming soon', ...quarters, String(now.getFullYear() + 1)];
}

/** Say when a game comes out, for when the store has it wrong or not at all. */
export function ReleaseDateDialog({ game, onClose, onSave }: { game: Game; onClose: () => void; onSave: (meta: MetaData) => void }) {
  const release = parseGameRelease(game);
  const [known, setKnown] = useState<Known>(release.unreleased && !release.isoDay ? 'roughly' : 'day');
  const [day, setDay] = useState(release.isoDay ?? '');
  const [window, setWindow] = useState(release.isoDay ? '' : game.meta?.releaseDate ?? '');

  const save = () => {
    const year = game.meta?.releaseYear ?? null;
    if (known === 'out') return onSave(patchMeta(game, { edited: true, releaseDate: null, comingSoon: false }));
    if (known === 'day') {
      const [y, m, d] = day.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      return onSave(patchMeta(game, {
        edited: true,
        releaseDate: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        comingSoon: date.getTime() > Date.now(),
        releaseYear: y,
      }));
    }
    const label = window.trim() || 'Coming soon';
    onSave(patchMeta(game, { edited: true, releaseDate: label, comingSoon: true, releaseYear: Number(/\b20\d{2}\b/.exec(label)?.[0]) || year }));
  };

  return (
    <Modal title={`When is ${game.title} out?`} size="md" onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Segmented label="What you know" value={known} options={KNOWN} onChange={setKnown} />
        {known === 'day' && (
          <label className="orbit-field">
            <span>Release day</span>
            <input type="date" required value={day} onChange={(event) => setDay(event.target.value)} className="orbit-input" />
          </label>
        )}
        {known === 'roughly' && (
          <div className="grid gap-2">
            <label className="orbit-field">
              <span>Roughly when</span>
              <input value={window} onChange={(event) => setWindow(event.target.value)} placeholder="Coming soon" className="orbit-input" />
            </label>
            <div className="flex flex-wrap gap-1">
              {guesses().map((guess) => <button key={guess} type="button" className="orbit-btn-solid" onClick={() => setWindow(guess)}>{guess}</button>)}
            </div>
          </div>
        )}
        {known === 'out' && <p className="text-sm text-muted">It leaves the Releases page and stays on your Backlog.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="orbit-btn-plain" onClick={onClose}>Cancel</button>
          <button type="submit" className="orbit-btn-solid" disabled={known === 'day' && !day}>Save</button>
        </div>
      </form>
    </Modal>
  );
}
