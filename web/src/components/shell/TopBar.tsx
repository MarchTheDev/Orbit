import { useRef } from 'react';
import { Search, Tv, X } from 'lucide-react';
import type { Page, Settings } from '../../types';
import { PLACES, placeOf } from '../../data/places';
import { customTitleBar } from '../../services/windowChrome';
import { Logo } from '../ui/Logo';
import { MusicButton } from '../MusicButton';
import { WindowControls } from '../WindowControls';

/**
 * The bar across the top: five places, one search, and the window's buttons.
 *
 * Typing in the search narrows the library as it is typed. Ctrl K opens the
 * command palette, which also finds pages, settings and actions.
 */
export function TopBar({
  page,
  onNavigate,
  query,
  onQuery,
  onOpenPalette,
  sound,
  setSound,
  showMusic,
  showBars,
  onOpenSoundSettings,
  onTv,
}: {
  page: Page;
  onNavigate: (page: Page) => void;
  query: string;
  onQuery: (query: string) => void;
  onOpenPalette: () => void;
  sound: Settings['sound'];
  setSound: (next: Settings['sound']) => void;
  showMusic: boolean;
  showBars: boolean;
  onOpenSoundSettings: () => void;
  onTv: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const here = placeOf(page).id;
  const drag = customTitleBar || undefined;

  return (
    <header className={customTitleBar ? 'orbit-topbar orbit-topbar-native' : 'orbit-topbar'} data-tauri-drag-region={drag}>
      <button type="button" className="orbit-brand" onClick={() => onNavigate('library')} aria-label="Orbit, go to the library">
        <Logo className="size-6 shrink-0" animated={false} />
        <span>Orbit</span>
      </button>

      <nav className="orbit-places" aria-label="Main">
        {PLACES.map((place) => (
          <button
            key={place.id}
            type="button"
            aria-current={place.id === here ? 'page' : undefined}
            onClick={() => onNavigate(place.rooms[0].page)}
          >
            {place.label}
          </button>
        ))}
      </nav>

      <div className="orbit-topbar-gap" data-tauri-drag-region={drag} />

      <div className="orbit-search" role="search">
        <Search className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
        <input
          ref={input}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            if (query) onQuery('');
            else event.currentTarget.blur();
          }}
          placeholder="Search library"
          aria-label="Search library"
          spellCheck={false}
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onQuery('');
              input.current?.focus();
            }}
          >
            <X className="size-3.5" />
          </button>
        ) : (
          <button type="button" className="orbit-keycap" onClick={onOpenPalette} title="Find pages, settings and actions" aria-label="Open the command palette">
            Ctrl K
          </button>
        )}
      </div>

      {showMusic && <MusicButton sound={sound} onChange={setSound} showBars={showBars} onOpenSettings={onOpenSoundSettings} />}
      <button type="button" className="orbit-iconbtn" onClick={onTv} aria-label="TV mode" title="TV mode">
        <Tv className="size-[18px]" strokeWidth={1.5} />
      </button>
      <WindowControls />
    </header>
  );
}
