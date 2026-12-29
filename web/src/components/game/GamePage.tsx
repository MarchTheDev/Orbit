import { GameJournal } from '../journal/GameJournal';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Check, MoreHorizontal, Pencil, Square, Heart } from 'lucide-react';
import type { ActiveSession, Game } from '../../types';
import { markPadFocus, padJustActivated } from '../../hooks/useGamepad';
import type { MenuItem } from '../ui/ContextMenu';
import { Popover } from '../ui/Popover';
import { cn } from '../../utils/cn';
import { AchievementsTab } from './AchievementsTab';
import { GameCaptures } from './GameCaptures';
import { GameFiles } from './GameFiles';
import { GamePoster } from './GamePoster';
import { GameReview } from './GameReview';
import { GameSessions } from './GameSessions';
import { GameStory } from './GameStory';
import { LazySection } from './LazySection';
import { PlayButton } from './PlayButton';

const SECTIONS = [
  { id: 'story', label: 'Story' },
  { id: 'review', label: 'Your review' },
  { id: 'journal', label: 'Journal' },
  { id: 'time', label: 'Time' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'captures', label: 'Captures' },
  { id: 'files', label: 'Files and launch' },
] as const;
const anchor = (id: (typeof SECTIONS)[number]['id']) => `orbit-game-${id}`;

/** The section at the top of the window, or the last one that has gone past it. */
function sectionInView(page: HTMLElement): number {
  const top = (page.closest('.orbit-scroll')?.getBoundingClientRect().top ?? 0) + 120;
  const reached = SECTIONS.filter((section) => (page.querySelector(`#${anchor(section.id)}`)?.getBoundingClientRect().top ?? Infinity) <= top);
  return reached.length - 1;
}

/**
 * One game: its box on the left, and everything about it on one page.
 *
 * Opened from the Backlog it is about a game somebody is deciding on, so it
 * has nothing in it that starts anything.
 */
export function GamePage({
  game,
  context,
  session,
  now,
  menu,
  showArtwork,
  onEdit,
  onUpdate,
  onSetPlaytime,
  onPlay,
  onStop,
  onRunLaunch,
  onRunCompanion,
  onFindOnSteam,
  ownButtons,
  onButtons,
  onChanged,
  onBack,
}: {
  game: Game;
  context: 'library' | 'backlog';
  /** Whatever is running now, this game or another. */
  session: ActiveSession | null;
  now: number;
  /** The same actions a right click on the game offers. */
  menu: MenuItem[];
  /** Whether the game's own picture fills the poster. */
  showArtwork: boolean;
  onEdit: () => void;
  onUpdate: (patch: Partial<Game>) => void;
  onSetPlaytime: (totalSecs: number) => Promise<void>;
  onPlay: () => void;
  onStop: () => void;
  onRunLaunch: (index: number) => void;
  onRunCompanion: (index: number) => void;
  onFindOnSteam: () => void;
  /** Whether a controller's buttons were changed for this game. */
  ownButtons: boolean;
  onButtons: () => void;
  onChanged: () => void;
  onBack: () => void;
}) {
  const page = useRef<HTMLDivElement>(null);
  const own = session?.gameId === game.id ? session : null;
  const liveSecs = own ? Math.max(0, Math.floor((now - own.startedAtMs) / 1000)) : 0;

  useCloseOnEscape(onBack);

  // A controller that opened this page lands on Play. A mouse keeps its focus.
  useLayoutEffect(() => {
    if (!document.documentElement.classList.contains('orbit-pad') || !padJustActivated()) return;
    const frame = window.requestAnimationFrame(() => {
      const play = page.current?.querySelector<HTMLElement>('[data-orbit-play]');
      if (!play) return;
      markPadFocus(play);
      play.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [game.id]);

  const jump = (index: number) => {
    page.current?.querySelector(`#${anchor(SECTIONS[index].id)}`)?.scrollIntoView({ block: 'start' });
  };

  // The shoulder buttons walk this page's sections while it is open. Stopping
  // the event at once is what keeps the app from changing page as well.
  useEffect(() => {
    const onPage = (event: Event) => {
      event.stopImmediatePropagation();
      if (!page.current) return;
      const step = (event as CustomEvent<string>).detail === 'left' ? -1 : 1;
      jump(Math.max(0, Math.min(SECTIONS.length - 1, sectionInView(page.current) + step)));
    };
    window.addEventListener('orbit-pad-page', onPage, true);
    return () => window.removeEventListener('orbit-pad-page', onPage, true);
  }, []);

  return (
    <div ref={page} className="orbit-game" data-orbit-game-page={game.id}>
      <GamePoster game={game} showArtwork={showArtwork} onBack={onBack}>
        <div className="orbit-poster-play">
          <PrimaryAction context={context} game={game} running={own !== null} onUpdate={onUpdate} onPlay={onPlay} onStop={onStop}>
            <PlayButton game={game} running={own !== null} onPlay={onPlay} onStop={onStop} onRunLaunch={onRunLaunch} onRunCompanion={onRunCompanion} />
          </PrimaryAction>
        </div>
        <div className="orbit-poster-actions">
          <button type="button" className="orbit-poster-btn" onClick={onEdit}>
            <Pencil className="size-4" strokeWidth={1.5} /> Edit
          </button>
          <button
            type="button"
            className="orbit-poster-btn"
            aria-pressed={game.favorite}
            onClick={() => onUpdate({ favorite: !game.favorite })}
          >
            <Heart className="size-4" strokeWidth={1.5} fill={game.favorite ? 'currentColor' : 'none'} /> Favorite
          </button>
          <Popover label="More actions" role="menu" align="end" className="is-above" buttonClassName="orbit-poster-btn" button={<MoreHorizontal className="size-4" strokeWidth={1.5} />}>
            {(close) => <MenuRows items={menu} onDone={close} />}
          </Popover>
        </div>
        {session && !own && <p className="orbit-poster-note">{session.gameTitle} is still running</p>}
      </GamePoster>

      <div className="orbit-gamedoc">
        <nav className="orbit-jump" aria-label={`Sections of ${game.title}`}>
          {SECTIONS.map((section, index) => (
            <button key={section.id} type="button" onClick={() => jump(index)}>{section.label}</button>
          ))}
        </nav>
        <section id={anchor('story')}><GameStory game={game} liveSecs={liveSecs} onUpdate={onUpdate} /></section>
        <section id={anchor('review')}><GameReview game={game} onUpdate={onUpdate} /></section>
        <section id={anchor('journal')}>
          <div className="orbit-section-head"><h2>Journal</h2></div>
          <GameJournal game={game} onNotes={(notes) => onUpdate({ notes })} />
        </section>
        <LazySection id={anchor('time')}>
          <GameSessions game={game} session={own} now={now} onSetPlaytime={onSetPlaytime} onChanged={onChanged} />
        </LazySection>
        <LazySection id={anchor('achievements')}><AchievementsTab game={game} onUpdate={onUpdate} /></LazySection>
        <LazySection id={anchor('captures')}>
          <div className="orbit-section-head"><h2>Captures</h2></div>
          <GameCaptures game={game} />
        </LazySection>
        <section id={anchor('files')}><GameFiles game={game} onEdit={onEdit} onFindOnSteam={onFindOnSteam} ownButtons={ownButtons} onButtons={onButtons} /></section>
      </div>
    </div>
  );
}

/** Play for a game in the library, or the step before it for a planned one. */
function PrimaryAction({
  context,
  game,
  running,
  onUpdate,
  onPlay,
  onStop,
  children,
}: {
  context: 'library' | 'backlog';
  game: Game;
  running: boolean;
  onUpdate: (patch: Partial<Game>) => void;
  onPlay: () => void;
  onStop: () => void;
  children: ReactNode;
}) {
  if (!game.planned && context === 'library') return children;
  return (
    <>
      {running && (
        <button type="button" className="orbit-play is-stop" onClick={onStop}>
          <Square className="size-3.5" fill="currentColor" strokeWidth={0} /> Stop
        </button>
      )}
      {game.planned && (
        <button type="button" className="orbit-play" data-orbit-play="" onClick={() => onUpdate({ planned: false, status: 'backlog' })}>
          <Check className="size-4" /> I own this now
        </button>
      )}
      {game.planned && !running && context === 'library' && (
        <button type="button" className="orbit-btn-plain" title="Start the clock for a game played somewhere else" onClick={onPlay}>Time it</button>
      )}
    </>
  );
}

function MenuRows({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return items.map((item, index) => {
    if (item.kind === 'label') return null;
    if (item.kind === 'sep') return <hr key={index} />;
    const Icon = item.icon;
    return (
      <button
        key={index}
        type="button"
        role="menuitem"
        disabled={item.disabled}
        className={cn('orbit-menu-row', item.danger && 'is-danger')}
        onClick={() => {
          onDone();
          item.onSelect?.();
        }}
      >
        {Icon && <Icon className="size-4" />} {item.label}
      </button>
    );
  });
}

/** Escape goes back, unless something is open or being typed in. */
function useCloseOnEscape(onBack: () => void) {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      if (document.body.dataset.orbitViewerOpen === 'true') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      back.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
