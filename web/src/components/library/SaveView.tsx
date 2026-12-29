import { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { Popover } from '../ui/Popover';

/** Keeps the filters that are on now as a view with a name. */
export function SaveView({ onSave }: { onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <Popover label="Save this view" className="w-72" button={<><Bookmark className="size-4" strokeWidth={1.5} /> Save this view</>}>
      {(close) => (
        <form
          className="orbit-saveview"
          onSubmit={(event) => {
            event.preventDefault();
            const wanted = name.trim();
            if (!wanted) return;
            onSave(wanted);
            setName('');
            close();
          }}
        >
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={32} placeholder="Name" aria-label="Name for this view" />
          <button type="submit" className="orbit-btn-solid" disabled={!name.trim()}>Save</button>
        </form>
      )}
    </Popover>
  );
}
