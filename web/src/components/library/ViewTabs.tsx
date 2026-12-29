import type { LibraryQuery, LibraryView } from '../../types';
import { sameQuery } from '../../utils/libraryQuery';
import { Popover } from '../ui/Popover';
import { MoreHorizontal, Trash2 } from 'lucide-react';

/**
 * The library's title: the views, with the open one lit.
 *
 * A saved view that has been changed since it was opened shows Update, so
 * trying a filter never rewrites the view by accident.
 */
export function ViewTabs({
  views,
  saved,
  activeId,
  query,
  count,
  onOpen,
  onUpdate,
  onDelete,
}: {
  views: LibraryView[];
  /** The ones the player made, which are the ones that can be changed. */
  saved: LibraryView[];
  activeId: string;
  query: LibraryQuery;
  count: number;
  onOpen: (view: LibraryView) => void;
  onUpdate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const own = saved.find((view) => view.id === activeId);
  return (
    <div className="orbit-viewtabs">
      <h1 className="sr-only">Library</h1>
      <nav className="orbit-rooms" aria-label="Library views">
        {views.map((view) => (
          <button
            key={view.id}
            type="button"
            aria-current={view.id === activeId ? 'page' : undefined}
            onClick={() => onOpen(view)}
          >
            {view.name}
            {view.id === activeId && <span className="orbit-rooms-count">{count}</span>}
          </button>
        ))}
      </nav>
      {own && !sameQuery(own.query, query) && (
        <button type="button" className="orbit-btn-plain" onClick={() => onUpdate(own.id)}>Update view</button>
      )}
      {own && (
        <Popover label={`Options for ${own.name}`} role="menu" align="start" buttonClassName="orbit-iconbtn" button={<MoreHorizontal className="size-4" />}>
          {(close) => (
            <button
              type="button"
              role="menuitem"
              className="orbit-menu-row is-danger"
              onClick={() => {
                close();
                onDelete(own.id);
              }}
            >
              <Trash2 className="size-4" /> Delete this view
            </button>
          )}
        </Popover>
      )}
    </div>
  );
}
