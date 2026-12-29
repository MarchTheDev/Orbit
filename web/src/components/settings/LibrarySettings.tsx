import { useRef } from 'react';
import { Eye, EyeOff, GripVertical } from 'lucide-react';
import type { Page } from '../../types';
import { LIBRARY_FILTERS, orderedLibraryFilters, type Filter } from '../../data/libraryFilters';
import { useDragReorder } from '../../hooks/useDragReorder';
import { moveInOrder } from '../../utils/reorder';
import { cn } from '../../utils/cn';
import { Group, Row, SwitchRow, type SectionProps } from './parts';

/** The built-in lists: dragged into order, and hidden one at a time. */
function LibraryLists({ order, hidden, onChange }: { order: Filter[]; hidden: Filter[]; onChange: (order: Filter[], hidden: Filter[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const filters = orderedLibraryFilters(order).map((item) => item.id);
  const visible = filters.filter((id) => !hidden.includes(id)).length;
  const { bind, dragging } = useDragReorder(
    (fromId, toId, after) => onChange(moveInOrder(filters, fromId, toId, after) as Filter[], hidden),
    { container: list },
  );
  return (
    <ul ref={list} className="orbit-setlist">
      {filters.map((id) => {
        const definition = LIBRARY_FILTERS.find((item) => item.id === id);
        if (!definition) return null;
        const shown = !hidden.includes(id);
        // All games is always one press away.
        const fixed = id === 'all' || (shown && visible <= 1);
        return (
          <li key={id} {...bind(id)} className={cn(dragging === id && 'is-dragging', !shown && 'is-off')}>
            <GripVertical aria-hidden />
            <span>{definition.label}</span>
            <button
              type="button"
              className="orbit-iconbtn"
              disabled={fixed}
              aria-pressed={shown}
              aria-label={`${shown ? 'Hide' : 'Show'} ${definition.label}`}
              title={fixed ? 'This list always shows' : shown ? 'Hide this list' : 'Show this list'}
              onClick={() => onChange(filters, shown ? [...hidden, id] : hidden.filter((item) => item !== id))}
            >
              {shown ? <Eye /> : <EyeOff />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function LibrarySettings({ settings, setSettings, onNavigate }: SectionProps & { onNavigate: (page: Page) => void }) {
  return (
    <>
      <Group title="Adding games">
        <SwitchRow
          label="Add new games to the Backlog"
          hint="Games you add or import are also queued there."
          checked={settings.syncBacklog === true}
          onChange={(syncBacklog) => setSettings({ syncBacklog })}
        />
        <SwitchRow
          label="Add new games to the Journal"
          hint="Entries you already wrote are not touched."
          checked={settings.syncJournal !== false}
          onChange={(syncJournal) => setSettings({ syncJournal })}
        />
        <Row label="Launchers and folders" hint="Bring in games from Steam, Epic, GOG and others, or choose the folders Orbit may move games between.">
          <button type="button" className="orbit-btn-solid" onClick={() => onNavigate('launchers')}>Launchers</button>
          <button type="button" className="orbit-btn-solid" onClick={() => onNavigate('storage')}>Storage</button>
        </Row>
      </Group>
      <Group title="Home">
        <SwitchRow
          label="Show upcoming releases on Home"
          hint="A row with the games you are waiting for."
          checked={settings.showBacklogCalendar !== false}
          onChange={(showBacklogCalendar) => setSettings({ showBacklogCalendar })}
        />
      </Group>
      <Group title="Order of the Library lists" find note="Drag a list to move it, or hide the ones you do not use.">
        <LibraryLists
          order={orderedLibraryFilters(settings.libraryFilterOrder).map((item) => item.id)}
          hidden={settings.hiddenLibraryFilters ?? []}
          onChange={(libraryFilterOrder, hiddenLibraryFilters) => setSettings({ libraryFilterOrder, hiddenLibraryFilters })}
        />
      </Group>
    </>
  );
}
