import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { Game, Settings } from '../../types';
import { focusTv, useTvKeys } from '../../hooks/useTvKeys';
import { useTvPrefs } from '../../hooks/useTvPrefs';
import { TV_ROW, orderedForTv, searchTv, tvLine } from '../../utils/tvGames';
import { warmCover } from '../ui/Cover';
import { TvBackdrop } from './TvBackdrop';
import { TvCovers } from './TvCovers';
import { TvDetails } from './TvDetails';
import { TvKeyboard } from './TvKeyboard';
import { TvOptions } from './TvOptions';
import { buttonFor, buttonPrint, type PadCommand, type PadMap, type PadNames } from '../../utils/padMap';
import { TvPlay } from './TvPlay';

type View = 'home' | 'all' | 'search';

interface PadLabels {
  map: PadMap;
  names: PadNames;
}

/** What each button does right now, along the bottom of the screen. */
function Hints({ rows, pad }: { rows: [command: PadCommand, does: string][]; pad: PadLabels }) {
  return (
    <footer className="orbit-tv-hints" aria-hidden>
      {rows.map(([command, does]) => {
        const button = buttonFor(command, pad.map);
        return button !== null && <span key={command}><kbd>{buttonPrint(button, pad.names)}</kbd>{does}</span>;
      })}
    </footer>
  );
}

/**
 * TV mode: the chosen game fills the screen, and the ones you played last are
 * in a row under it. Everything works with a controller, a keyboard or a mouse.
 */
export function TvMode({
  pad,
  games,
  runningId,
  sound,
  setSound,
  onPlay,
  onStop,
  onExit,
  onOpenSettings,
  onAddGame,
  onEditGame,
  onToggleFavorite,
  onRate,
  onPower,
}: {
  /** The buttons as they are set now, for the hints along the bottom. */
  pad: PadLabels;
  games: Game[];
  /** The game with the clock running, if there is one. */
  runningId: string | null;
  sound: Settings['sound'];
  setSound: (next: Settings['sound']) => void;
  onPlay: (game: Game) => void;
  onStop: () => void;
  onExit: () => void;
  onOpenSettings: () => void;
  onAddGame: () => void;
  onEditGame: (game: Game) => void;
  onToggleFavorite: (id: string) => void;
  onRate: (id: string, myRating: number) => void;
  /** Close Orbit once the window is back to its own size. */
  onPower: () => void;
}) {
  const [prefs, setPrefs] = useTvPrefs();
  const [view, setView] = useState<View>('home');
  const [text, setText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(runningId);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [options, setOptions] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const leave = useRef<HTMLButtonElement>(null);
  /** Typing on a real keyboard hands the focus to the first result. */
  const typed = useRef(false);

  const { recent, all } = useMemo(() => {
    const shown = (order: 'recent' | 'az') => {
      const list = orderedForTv(games, order);
      const ready = prefs.scope === 'startable' ? list.filter((game) => game.launch.kind !== 'none') : list;
      return ready.length > 0 ? ready : list;
    };
    const byLastPlayed = shown('recent');
    return { recent: byLastPlayed, all: prefs.order === 'az' ? shown('az') : byLastPlayed };
  }, [games, prefs.order, prefs.scope]);

  const row = useMemo(() => {
    if (view === 'all') return all;
    if (view === 'search') return searchTv(recent, text);
    return recent.slice(0, TV_ROW);
  }, [view, all, recent, text]);

  const detailed = detailId ? recent.find((game) => game.id === detailId) ?? null : null;
  const selected = detailed ?? row.find((game) => game.id === selectedId) ?? row[0] ?? null;
  const running = runningId ? games.find((game) => game.id === runningId) ?? null : null;

  useEffect(() => {
    document.documentElement.classList.add('orbit-tv');
    return () => document.documentElement.classList.remove('orbit-tv');
  }, []);

  useEffect(() => {
    const at = selected ? row.indexOf(selected) : -1;
    for (const game of row.slice(Math.max(0, at - 2), at + 5)) warmCover(game);
  }, [row, selected]);

  // Each screen opens with the focus where the first press is wanted.
  useLayoutEffect(() => {
    const within = root.current?.querySelector('[role="dialog"]') ?? root.current;
    const cover = within?.querySelector<HTMLElement>('[data-tv-cover][aria-current="true"]');
    const start = within?.querySelector<HTMLElement>('[data-tv-start]');
    focusTv(view === 'search' || detailId || options ? start ?? cover : cover ?? start);
  }, [view, detailId, options]);

  useLayoutEffect(() => {
    if (!typed.current) return;
    typed.current = false;
    focusTv(root.current?.querySelector<HTMLElement>('[data-tv-cover]'));
  }, [text]);

  const go = (next: View) => {
    setOptions(false);
    setDetailId(null);
    setText('');
    setView(next);
  };
  const play = (game: Game | null) => {
    if (!game) return;
    if (game.id === runningId) onStop();
    else onPlay(game);
  };
  const open = (game: Game) => {
    setSelectedId(game.id);
    setDetailId(game.id);
  };
  const press = (key: string) => {
    setSelectedId(null);
    setText((current) => (key === 'del' ? current.slice(0, -1) : (current + key).replace(/^ +/, '')));
  };
  const back = () => {
    if (options) setOptions(false);
    else if (detailId) setDetailId(null);
    else if (view !== 'home') go('home');
    // Leaving is one more press, so Back can never drop you onto the desktop.
    else if (document.activeElement === leave.current) focusTv(root.current?.querySelector<HTMLElement>('[data-tv-cover][aria-current="true"]'));
    else focusTv(leave.current);
  };

  useTvKeys(root, {
    back,
    play: () => play(running ?? selected),
    search: () => go(view === 'search' ? 'home' : 'search'),
    details: () => selected && !options && (detailId ? setDetailId(null) : open(selected)),
    favorite: () => selected && !options && onToggleFavorite(selected.id),
    page: () => go(view === 'all' ? 'home' : 'all'),
    type: (key) => {
      if (options || detailId || (view !== 'search' && key === 'del')) return;
      typed.current = true;
      if (view !== 'search') {
        setView('search');
        setText('');
      }
      press(key);
    },
  });

  const closeThen = (run: () => void) => () => {
    setOptions(false);
    run();
  };
  const isRunning = selected !== null && selected.id === runningId;
  const act = isRunning ? 'Stop' : 'Play';

  return (
    <div ref={root} data-orbit-tv="1" data-cover={prefs.cover} className="orbit-tv">
      {selected && prefs.backdrop && <TvBackdrop game={selected} dim={view === 'home' && !detailed ? prefs.dim : 'deep'} />}

      <header className="orbit-tv-top">
        <strong>Orbit</strong>
        {running && !detailed && (
          <p role="status">
            Playing {running.title}
            <button type="button" aria-label="Stop the session" onClick={onStop}>Stop</button>
          </p>
        )}
        <nav aria-label="TV mode">
          {view !== 'home' && <button type="button" onClick={() => go('home')}>Home</button>}
          <button type="button" aria-pressed={view === 'all'} onClick={() => go('all')}>All games</button>
          <button type="button" aria-pressed={view === 'search'} onClick={() => go('search')}><Search size={18} strokeWidth={1.75} /> Search</button>
          <button type="button" aria-expanded={options} onClick={() => setOptions(true)}>Options</button>
          <button ref={leave} type="button" onClick={onExit}>Leave TV mode</button>
        </nav>
      </header>

      {detailed ? (
        <>
          <TvDetails
            game={detailed}
            running={isRunning}
            onPlay={() => onPlay(detailed)}
            onStop={onStop}
            onEdit={() => onEditGame(detailed)}
            onFavourite={() => onToggleFavorite(detailed.id)}
            onRate={(myRating) => onRate(detailed.id, myRating)}
            onBack={() => setDetailId(null)}
          />
          <Hints pad={pad} rows={[['activate', 'Choose'], ['details', 'Close'], ['back', 'Back']]} />
        </>
      ) : view === 'search' ? (
        <main className="orbit-tv-stage">
          <h1 className="orbit-tv-typed" data-tv-typed="" aria-live="polite">{text || 'Search'}</h1>
          <TvKeyboard onKey={press} />
          {row.length > 0
            ? <TvCovers games={row} selectedId={selected?.id ?? null} runningId={runningId} onSelect={setSelectedId} onPress={play} />
            : <p className="orbit-tv-none">No game by that name</p>}
          <Hints pad={pad} rows={[['activate', 'Play'], ['details', 'Details'], ['search', 'Close search'], ['back', 'Back']]} />
        </main>
      ) : !selected ? (
        <main className="orbit-tv-stage">
          <h1>No games yet</h1>
          <p className="orbit-tv-line">Games in your library show up here</p>
          <div className="orbit-tv-actions"><button type="button" className="is-play" data-tv-start="" onClick={onAddGame}>Add a game</button></div>
        </main>
      ) : view === 'all' ? (
        <main className="orbit-tv-all">
          <h1>All games <small>{all.length}</small></h1>
          <div data-tv-scroll=""><TvCovers grid named games={all} selectedId={selected.id} runningId={runningId} onSelect={setSelectedId} onPress={open} /></div>
          <Hints pad={pad} rows={[['activate', 'Details'], ['search', 'Search'], ['page-right', 'Home'], ['back', 'Back']]} />
        </main>
      ) : (
        <main className="orbit-tv-stage">
          <h1 data-long={selected.title.length > 22 || undefined}>{selected.title}</h1>
          <p className="orbit-tv-line">{tvLine(selected)}</p>
          <div className="orbit-tv-actions">
            <TvPlay running={isRunning} onPlay={() => onPlay(selected)} onStop={onStop} />
            <button type="button" onClick={() => open(selected)}>Details</button>
          </div>
          <TvCovers games={row} selectedId={selected.id} runningId={runningId} onSelect={setSelectedId} onPress={play} />
          <Hints pad={pad} rows={[['activate', act], ['details', 'Details'], ['search', 'Search'], ['page-right', 'All games'], ['back', 'Leave']]} />
        </main>
      )}

      {options && (
        <TvOptions
          prefs={prefs}
          onPrefs={setPrefs}
          sound={sound}
          onSound={setSound}
          onAddGame={closeThen(onAddGame)}
          onOpenSettings={closeThen(onOpenSettings)}
          onQuit={onPower}
          onClose={() => setOptions(false)}
        />
      )}
    </div>
  );
}
