import { CalendarDays, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { usePlanning } from '../../hooks/usePlanning';
import type { Game } from '../../types';
import { releaseCountdown, type UpcomingBacklogEntry } from '../../utils/releaseCalendar';
import { Cover } from '../ui/Cover';
import { HeadStat, PageHead } from '../ui/Page';
import { ReleaseMonth } from './ReleaseMonth';

/** The day a game is out, large, or the store's own words when there is none. */
const dayOf = ({ exactDate, label }: UpcomingBacklogEntry['release']) =>
  exactDate
    ? exactDate.toLocaleDateString('en-US', { day: 'numeric', month: 'long', ...(exactDate.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
    : label || 'No date yet';

/** Games being waited for, nearest first. */
export function Releases({
  games,
  upcoming,
  lookUp,
  onAdd,
  onUpdate,
  onSetDate,
}: {
  games: Game[];
  upcoming: UpcomingBacklogEntry[];
  /** Whether Orbit may ask the store for facts. */
  lookUp: boolean;
  onAdd: (game: Game) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  onSetDate: (id: string) => void;
}) {
  const [byMonth, setByMonth] = useState(false);
  const planning = usePlanning({ games, onAdd, onUpdate, lookUp });
  const dated = useMemo(() => upcoming.filter(({ release }) => release.exactDate), [upcoming]);

  return (
    <div className="orbit-page">
      <PageHead
        title="Releases"
        meta={
          <>
            <HeadStat value={upcoming.length} label={upcoming.length === 1 ? 'game you are waiting for' : 'games you are waiting for'} />
            <span>Orbit tells you on the day</span>
          </>
        }
      >
        {dated.length > 0 && (
          <button type="button" className="orbit-btn-plain" aria-pressed={byMonth} onClick={() => setByMonth(!byMonth)}>
            <CalendarDays className="size-4" strokeWidth={1.5} />
            By month
          </button>
        )}
        <button type="button" className="orbit-btn-solid" onClick={() => planning.open()}>
          <Plus className="size-4" strokeWidth={1.5} />
          Follow a game
        </button>
      </PageHead>

      {upcoming.length === 0 && (
        <div className="orbit-empty">
          <strong>Nothing to wait for yet</strong>
          <span>Follow a game that is not out, and its release date shows up here.</span>
        </div>
      )}
      {byMonth && dated.length > 0 && <ReleaseMonth entries={dated} onOpen={planning.open} />}
      <div className="orbit-releasewall">
        {(byMonth ? upcoming.filter(({ release }) => !release.exactDate) : upcoming).map(({ game, release }) => (
          <article key={game.id} data-orbit-game={game.id}>
            <button type="button" className="orbit-release-open" data-orbit-pad="tile" onClick={() => planning.open(game)} aria-label={game.title}>
              <Cover game={game} className="orbit-gametile-cover" />
            </button>
            <button type="button" className="orbit-release-day" onClick={() => onSetDate(game.id)} title="Change the release date">
              {dayOf(release)}
            </button>
            <strong>{game.title}</strong>
            <small>{[release.exactDate ? releaseCountdown(release) : null, game.planPlatform].filter(Boolean).join(', ')}</small>
          </article>
        ))}
      </div>
      {planning.dialog}
    </div>
  );
}
