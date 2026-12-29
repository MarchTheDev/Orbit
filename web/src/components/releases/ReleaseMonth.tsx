import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Game } from '../../types';
import { cn } from '../../utils/cn';
import { buildPersonalCalendarGrid, type UpcomingBacklogEntry } from '../../utils/releaseCalendar';
import { Cover } from '../ui/Cover';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The same releases on a month, opening on the first one with a day. */
export function ReleaseMonth({ entries, onOpen }: { entries: UpcomingBacklogEntry[]; onOpen: (game: Game) => void }) {
  const [month, setMonth] = useState(() => {
    const first = entries.find(({ release }) => release.exactDate)?.release.exactDate ?? new Date();
    return new Date(first.getFullYear(), first.getMonth(), 1);
  });
  const cells = useMemo(() => buildPersonalCalendarGrid(month.getFullYear(), month.getMonth(), entries), [month, entries]);
  const step = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));

  return (
    <section className="orbit-month">
      <div className="orbit-section-head">
        <h2>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
        <div className="flex">
          <button type="button" className="orbit-iconbtn" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft className="size-4" /></button>
          <button type="button" className="orbit-iconbtn" aria-label="Next month" onClick={() => step(1)}><ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div className="orbit-month-grid">
        {WEEKDAYS.map((day) => <span key={day} className="orbit-month-weekday">{day}</span>)}
        {cells.map((cell) => (
          <div key={cell.isoDay} className={cn('orbit-month-day', !cell.inMonth && 'is-outside', cell.isToday && 'is-today')}>
            <time dateTime={cell.isoDay}>{cell.date.getDate()}</time>
            {cell.entries.map(({ game }) => (
              <button key={game.id} type="button" data-orbit-game={game.id} onClick={() => onOpen(game)} title={game.title}>
                <Cover game={game} className="orbit-month-cover" />
                <span>{game.title}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
