import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, MoreHorizontal, Square, Star } from 'lucide-react';
import type { ActiveSession, Game } from '../../types';
import { markPadFocus, padJustActivated } from '../../hooks/useGamepad';
import type { MenuItem } from '../ui/ContextMenu';
import { Popover } from '../ui/Popover';
import { cn } from '../../utils/cn';
import { AchievementsTab } from './AchievementsTab';
import { GameCaptures } from './GameCaptures';
import { GameFacts } from './GameFacts';
import { GameHero } from './GameHero';
import { GameLogView } from './GameLogView';
import { GameOverview } from './GameOverview';
import { GameSessions } from './GameSessions';
import { PlayButton } from './PlayButton';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'journal', label: 'Journal' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'captures', label: 'Captures' },
] as const;
type GameTab = (typeof TABS)[number]['id'];

/**
 * One game, on a page of its own.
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
  onUpdate,
  onSetPlaytime,
  onPlay,
  onStop,
  onRunLaunch,
  onRunCompanion,
  onFindOnSteam,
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
  /** Whether the game's own picture fills the top of the page. */
  showArtwork: boolean;
  onUpdate: (patch: Partial<Game>) => void;
  onSetPlaytime: (totalSecs: number) => Promise<void>;
  onPlay: () => void;
  onStop: () => void;
  onRunLaunch: (index: number) => void;
  onRunCompanion: (index: number) => void;
  onFindOnSteam: () => void;
  onChanged: () => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<GameTab>('overview');
  const page = useRef<HTMLDivElement>(null);
  const own = session?.gameId === game.id ? session : null;
  const liveSecs = own ? Math.max(0, Math.floor((now - own.startedAtMs) / 1000)) : 0;
  const unlocked = game.achievements?.filter((item) => item.unlocked).length ?? 0;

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

  // The shoulder buttons walk this page's tabs while it is open. Stopping the
  // event at once is what keeps the app from changing place as well.
  useEffect(() => {
    const onPage = (event: Event) => {
      event.stopImmediatePropagation();
      const step = (event as CustomEvent<string>).detail === 'left' ? -1 : 1;
      setTab((current) => {
        const index = TABS.findIndex((item) => item.id === current);
        return TABS[(index + step + TABS.length) % TABS.length].id;
      });
    };
    window.addEventListener('orbit-pad-page', onPage, true);
    return () => window.removeEventListener('orbit-pad-page', onPage, true);
  }, []);

  return (
    <div ref={page} className="orbit-game" data-orbit-game-page={game.id}>
      <GameHero game={game} showArtwork={showArtwork} onBack={onBack}>
        <PrimaryAction context={context} game={game} running={own !== null} onUpdate={onUpdate} onPlay={onPlay} onStop={onStop}>
          <PlayButton game={game} running={own !== null} onPlay={onPlay} onStop={onStop} onRunLaunch={onRunLaunch} onRunCompanion={onRunCompanion} />
        </PrimaryAction>
        <button
          type="button"
          className={cn('orbit-iconbtn is-large', game.favorite && 'is-favorite')}
          aria-pressed={game.favorite}
          aria-label={game.favorite ? 'Remove from favorites' : 'Add to favorites'}
          title={game.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={() => onUpdate({ favorite: !game.favorite })}
        >
          <Star className="size-5" strokeWidth={1.5} fill={game.favorite ? 'currentColor' : 'none'} />
        </button>
        <Popover label="More actions" role="menu" align="start" buttonClassName="orbit-iconbtn is-large" button={<MoreHorizontal className="size-5" strokeWidth={1.5} />}>
          {(close) => <MenuRows items={menu} onDone={close} />}
        </Popover>
        {session && !own && <span className="orbit-hero-note">{session.gameTitle} is still running</span>}
      </GameHero>

      <div className="orbit-game-body">
        <GameFacts game={game} liveSecs={liveSecs} onStatus={(status) => onUpdate({ status })} />
        <div className="orbit-tabs" role="tablist" aria-label={game.title}>
          {TABS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>
              {item.label}
              {item.id === 'achievements' && !!game.achievements?.length && <span>{unlocked}/{game.achievements.length}</span>}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="orbit-game-panel">
          {tab === 'overview' && <GameOverview game={game} onUpdate={onUpdate} onFindOnSteam={onFindOnSteam} />}
          {tab === 'journal' && <GameLogView game={game} onNotes={(notes) => onUpdate({ notes })} />}
          {tab === 'achievements' && <AchievementsTab game={game} onUpdate={onUpdate} />}
          {tab === 'sessions' && <GameSessions game={game} session={own} now={now} onSetPlaytime={onSetPlaytime} onChanged={onChanged} />}
          {tab === 'captures' && <GameCaptures game={game} />}
        </div>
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
