import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Playthrough } from '../../types';

/** The playthroughs of a game. Each keeps its own entries and notes; time counted stays on the game. */
export function PlaythroughBar({
  runs,
  current,
  busy,
  onChoose,
  onAdd,
  onRename,
  onRemove,
}: {
  runs: Playthrough[];
  current: Playthrough | null;
  busy: boolean;
  onChoose: (run: Playthrough) => void;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (run: Playthrough) => void;
}) {
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const name = (text: string) => {
    if (!naming) return;
    setNaming(null);
    if (!text || (naming === 'rename' && text === current?.name)) return;
    if (naming === 'new') onAdd(text);
    else if (current) onRename(current.id, text);
  };
  return (
    <div className="orbit-runs">
      <div className="orbit-segmented" role="group" aria-label="Playthrough">
        {runs.map((run) => (
          <button key={run.id} type="button" disabled={busy} aria-pressed={run.id === current?.id} onClick={() => onChoose(run)}>{run.name}</button>
        ))}
      </div>
      {naming ? (
        <input
          key={naming}
          className="orbit-input !w-44"
          autoFocus
          defaultValue={naming === 'rename' ? current?.name : ''}
          placeholder="New game+"
          aria-label={naming === 'new' ? 'Name this playthrough' : 'New name'}
          onKeyDown={(event) => {
            if (event.key === 'Enter') name(event.currentTarget.value.trim());
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            setNaming(null);
          }}
          onBlur={(event) => name(event.target.value.trim())}
        />
      ) : (
        <>
          <button type="button" className="orbit-btn-plain" disabled={busy} onClick={() => setNaming('new')}>
            <Plus className="size-4" strokeWidth={1.5} />
            New playthrough
          </button>
          {current && (
            <button type="button" className="orbit-iconbtn" disabled={busy} aria-label={`Rename ${current.name}`} title="Rename" onClick={() => setNaming('rename')}>
              <Pencil className="size-4" strokeWidth={1.5} />
            </button>
          )}
          {current && runs.length > 1 && (
            <button type="button" className="orbit-iconbtn" disabled={busy} aria-label={`Remove ${current.name}`} title="Remove" onClick={() => onRemove(current)}>
              <Trash2 className="size-4" strokeWidth={1.5} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
