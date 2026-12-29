import type { ReactNode } from 'react';
import { useRoms } from '../../services/romLibrary';
import type { Game, Page } from '../../types';
import { fmtDate, fmtMinutes } from '../../utils/format';
import { inLibraryShelf } from '../../utils/library';
import { storyProgress } from '../../utils/libraryQuery';
import type { UpcomingBacklogEntry } from '../../utils/releaseCalendar';
import { releaseCountdown } from '../../utils/releaseCalendar';
import { romShelves } from '../../utils/roms';
import { SystemCards } from '../roms/SystemCards';
import { GameTile } from '../ui/GameTile';
import { ContinuePanel } from './ContinuePanel';
import { TimeDial } from './TimeDial';

const ROW = 8;
const newest = (field: 'lastPlayed' | 'addedAt') => (a: Game, b: Game) => (b[field] ?? '').localeCompare(a[field] ?? '');

/** Where Orbit opens: back into a game, or help choosing one. */
export function Home({
  games,
  upcoming,
  runningId,
  showArtwork,
  onPlay,
  onStop,
  onOpen,
  onNavigate,
  onAdd,
  onSystem,
}: {
  games: Game[];
  upcoming: UpcomingBacklogEntry[];
  runningId: string | null;
  showArtwork: boolean;
  onPlay: (game: Game) => void;
  onStop: () => void;
  onOpen: (id: string) => void;
  onNavigate: (page: Page) => void;
  onAdd: () => void;
  /** Open the ROMs of one console. */
  onSystem: (system: string) => void;
}) {
  const roms = useRoms();
  const shelf = games.filter((game) => inLibraryShelf(game) && !game.hidden);
  if (shelf.length === 0) {
    return (
      <div className="orbit-page">
        <div className="orbit-nogames">
          <h1>Start with your games</h1>
          <p>Bring in the ones a launcher has installed, or add a game by its program.</p>
          <div>
            <button type="button" className="orbit-play" onClick={() => onNavigate('launchers')}>Choose a launcher</button>
            <button type="button" className="orbit-play is-stop" onClick={onAdd}>Add a game</button>
          </div>
        </div>
      </div>
    );
  }

  const recent = [...shelf].sort(newest('lastPlayed'));
  const current = shelf.find((game) => game.id === runningId)
    ?? recent.find((game) => game.lastPlayed && game.status === 'playing')
    ?? recent[0];
  const going = recent.filter((game) => game.id !== current.id && game.status === 'playing' && game.playSecs > 0).slice(0, ROW);
  const nearly = shelf
    .map((game) => ({ game, progress: storyProgress(game) ?? 0 }))
    .filter(({ game, progress }) => game.status !== 'completed' && game.status !== 'dropped' && progress >= 0.7 && progress < 1)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, ROW);
  const added = [...shelf].sort(newest('addedAt')).slice(0, ROW);

  return (
    <div className="orbit-home">
      <div className="orbit-home-stage">
        <ContinuePanel game={current} running={current.id === runningId} showArtwork={showArtwork} onPlay={onPlay} onStop={onStop} onOpen={onOpen} />
        <TimeDial games={shelf} onOpen={onOpen} />
      </div>
      <div className="orbit-page">
        <Lane title="Keep going" more="Library" onMore={() => onNavigate('library')}>
          {going.map((game) => <GameTile key={game.id} game={game} line={fmtMinutes(game.playSecs / 60)} onOpen={onOpen} />)}
        </Lane>
        <Lane title="Nearly finished">
          {nearly.map(({ game, progress }) => <GameTile key={game.id} game={game} line={`${Math.round(progress * 100)}% of the story`} onOpen={onOpen} />)}
        </Lane>
        <Lane title="Coming out" more="Releases" onMore={() => onNavigate('releases')}>
          {upcoming.slice(0, ROW).map(({ game, release }) => <GameTile key={game.id} game={game} line={releaseCountdown(release)} onOpen={onOpen} />)}
        </Lane>
        {roms.files.length > 0 && (
          <section className="orbit-section">
            <div className="orbit-section-head">
              <h2>ROM shelves</h2>
              <button type="button" className="orbit-btn-plain" onClick={() => onNavigate('roms')}>ROMs</button>
            </div>
            <SystemCards shelves={romShelves(roms).slice(0, ROW)} onChoose={onSystem} />
          </section>
        )}
        <Lane title="New on the shelf">
          {added.map((game) => <GameTile key={game.id} game={game} line={`Added ${fmtDate(game.addedAt)}`} onOpen={onOpen} />)}
        </Lane>
      </div>
    </div>
  );
}

/** One row of covers. A row with nothing in it is not drawn. */
function Lane({ title, more, onMore, children }: { title: string; more?: string; onMore?: () => void; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <section className="orbit-section">
      <div className="orbit-section-head">
        <h2>{title}</h2>
        {more && <button type="button" className="orbit-btn-plain" onClick={onMore}>{more}</button>}
      </div>
      <div className="orbit-lane">{children}</div>
    </section>
  );
}
