import { ChevronDown, Play, Square } from 'lucide-react';
import type { Game } from '../../types';
import { alternativeLabel, usableAlternatives } from '../../utils/launchProfiles';
import { Popover } from '../ui/Popover';

function toolLabel(url: string | null | undefined, path: string): string {
  if (!url) return path.split(/[\\/]/).pop() || 'Program';
  try {
    return `Open ${new URL(url).hostname}`;
  } catch {
    return `Open ${url}`;
  }
}

/**
 * Play, and the other ways to start the game beside it.
 *
 * A saved launch is shown by the name it was given, because it is a way to
 * start the game. A tool is shown by its file, because it is a program.
 */
export function PlayButton({
  game,
  running,
  onPlay,
  onStop,
  onRunLaunch,
  onRunCompanion,
}: {
  game: Game;
  running: boolean;
  onPlay: () => void;
  onStop: () => void;
  onRunLaunch: (index: number) => void;
  onRunCompanion: (index: number) => void;
}) {
  if (running) {
    return (
      <button type="button" className="orbit-play is-stop" data-orbit-play="" onClick={onStop}>
        <Square className="size-3.5" fill="currentColor" strokeWidth={0} /> Stop
      </button>
    );
  }

  const profiles = usableAlternatives(game.companions);
  const tools = game.companions
    .map((companion, index) => ({ companion, index }))
    .filter(({ companion }) => companion.when !== 'alternative' && Boolean((companion.url ?? '').trim() || companion.path.trim()));

  return (
    <div className="orbit-playsplit">
      <button type="button" className="orbit-play" data-orbit-play="" onClick={onPlay}>
        <Play className="size-4" fill="currentColor" strokeWidth={0} /> Play
      </button>
      {profiles.length + tools.length > 0 && (
        <Popover label="Other ways to start this game" role="menu" align="start" buttonClassName="orbit-play is-more" button={<ChevronDown className="size-4" />}>
          {(close) => {
            const run = (action: () => void) => () => {
              close();
              action();
            };
            return (
              <>
                {profiles.length > 0 && <p className="orbit-menu-label">Start another way</p>}
                {profiles.map(({ companion, index }) => (
                  <button key={index} type="button" role="menuitem" className="orbit-menu-row" onClick={run(() => onRunLaunch(index))}>
                    <span className="min-w-0 truncate">{alternativeLabel(companion, index)}</span>
                    <small>{companion.extraArgs?.trim()}</small>
                  </button>
                ))}
                {tools.length > 0 && <p className="orbit-menu-label">Tools</p>}
                {tools.map(({ companion, index }) => (
                  <button key={index} type="button" role="menuitem" className="orbit-menu-row" onClick={run(() => onRunCompanion(index))}>
                    <span className="min-w-0 truncate">{toolLabel(companion.url, companion.path)}</span>
                    <small>{companion.countsAsPlaying ? 'Counts as playing' : ''}</small>
                  </button>
                ))}
              </>
            );
          }}
        </Popover>
      )}
    </div>
  );
}
