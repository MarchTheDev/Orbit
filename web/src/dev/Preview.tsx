/**
 * A page of the reworked surfaces, with sample data, for looking at them.
 *
 * Development only, reached at `/preview.html` on the dev server. Orbit's own
 * window is the real test, but it needs the desktop shell to have a library;
 * this renders whatever is finished so the shapes, spacing and type can be seen
 * in a browser before a build is made.
 */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DEFAULT_PAD_MAP } from '../utils/padMap';
import type { Game, Settings } from '../types';
import { DEFAULT_SETTINGS, SAMPLE_GAMES } from '../data/sampleGames';
import { applyTheme } from '../data/themes';
import { Statistics } from '../components/statistics/Statistics';
import { GameTile } from '../components/ui/GameTile';
import { Settings as SettingsPage } from '../components/settings/Settings';
import { Journal } from '../components/journal/Journal';
import { GameEditDialog } from '../components/detail/GameEditDialog';
import { AddGameModal } from '../components/modals/AddGameModal';
import { TvMode } from '../components/tv/TvMode';
import '../index.css';

const games = SAMPLE_GAMES;

/**
 * A game with all of the launch shapes in it, for the preview only: one tool
 * that rides along, one page, and two named launches - which is the point of
 * the page, and is hard to judge from an empty one.
 */
const PREVIEW_LAUNCH_GAME: Game = {
  ...(SAMPLE_GAMES.find((game) => game.title === 'Hollow Knight') ?? SAMPLE_GAMES[0]),
  // The preview never writes anything, so Play needs nothing to start.
  launch: { kind: 'executable', path: 'C:\\Games\\Hollow Knight\\hollow_knight.exe', args: '', workingDir: 'C:\\Games\\Hollow Knight' },
  exePath: 'C:\\Games\\Hollow Knight\\hollow_knight.exe',
  installDir: 'C:\\Games\\Hollow Knight',
  companions: [
    { path: 'C:\\Tools\\Lossless Scaling\\LosslessScaling.exe', args: '', url: null, when: 'alongside' },
    { path: '', args: '', url: 'https://hollowknight.wiki/map', when: 'alongside' },
    { path: '', args: '', url: null, when: 'alternative', name: 'Modded', extraArgs: '--enable-mods', starts: ['C:\\Tools\\Lumafly\\Lumafly.exe'], workingDir: null },
    { path: '', args: '', url: null, when: 'alternative', name: 'Completions run', extraArgs: '', starts: [], workingDir: 'D:\\Saves\\HK' },
  ],
};
const settings: Settings = { ...DEFAULT_SETTINGS };

const TABS = ['stardeck', 'statistics', 'settings', 'journal', 'editor', 'artwork', 'launch', 'extra', 'tools', 'add'] as const;
type Surface = (typeof TABS)[number];

/**
 * The surface in the address, so one can be linked to and reloaded.
 *
 * Stardeck takes the whole viewport, which means the bar above it is behind it:
 * `preview.html#stardeck` is how that page is opened again after a reload
 * without going through the menu to leave it first.
 */
function surfaceFromHash(): Surface {
  const named = window.location.hash.replace('#', '') as Surface;
  return TABS.includes(named) ? named : 'statistics';
}

function Preview() {
  const [surface, setSurfaceState] = useState<Surface>(surfaceFromHash);
  const setSurface = (next: Surface) => {
    window.location.hash = next;
    setSurfaceState(next);
  };
  const [editing, setEditing] = useState<Game | null>(null);
  const [localSettings, setLocalSettings] = useState<Settings>(settings);

  applyTheme(localSettings.theme);

  return (
    <div className="orbit-page">
      <div className="orbit-statsbar" style={{ marginBottom: 18 }}>
        <div className="orbit-period" role="group" aria-label="Surface">
          {TABS.map((id) => (
            <button key={id} aria-pressed={surface === id} onClick={() => setSurface(id)}>
              {id}
            </button>
          ))}
        </div>
        <span className="orbit-statsbar-lede">Development preview of the reworked surfaces, with sample data.</span>
      </div>

      {surface === 'stardeck' && (
        <div className="orbit-deck-preview" style={{ position: 'relative', height: '82vh', borderRadius: 18, overflow: 'hidden' }}>
          <TvMode
          pad={{ map: DEFAULT_PAD_MAP, names: 'xbox' }}
            games={games}
            onPlay={() => undefined}
            onStop={() => undefined}
            onExit={() => setSurface('statistics')}
            runningId={null}
            sound={localSettings.sound}
            setSound={(sound) => setLocalSettings((current) => ({ ...current, sound }))}
            onOpenSettings={() => setSurface('settings')}
            onAddGame={() => setSurface('add')}
            onEditGame={() => setSurface('editor')}
            onToggleFavorite={() => undefined}
          onRate={() => undefined}
            onPower={() => setSurface('statistics')}
          />
        </div>
      )}

      {surface === 'statistics' && <Statistics games={games} onOpenGame={() => undefined} />}

      {surface === 'settings' && (
        <SettingsPage
          settings={localSettings}
          setSettings={(patch) => setLocalSettings((current) => ({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) }))}
          replaceSettings={() => undefined}
          onNavigate={() => undefined}
          onOpenThemeManager={() => undefined}
          onClearLibrary={() => undefined}
          onReset={() => undefined}
          onLibraryChanged={() => undefined}
          update={null}
          onFoundUpdate={() => undefined}
        />
      )}

      {surface === 'journal' && (
        <Journal
          games={games.slice(0, 8)}
          allGames={games}
          onMembership={() => undefined}
          onUpdate={() => undefined}
          onEditGame={(id) => setEditing(games.find((game) => game.id === id) ?? null)}
          onOpenGame={() => undefined}
          order={[]}
          onOrder={() => undefined}
          focusRequest={null}
        />
      )}

      {surface === 'editor' && (
        <div>
          <p className="orbit-panelhint">Pick a game to open its editor.</p>
          <div className="orbit-lane">
            {games.slice(0, 6).map((game) => <GameTile key={game.id} game={game} onOpen={() => setEditing(game)} />)}
          </div>
        </div>
      )}

      {/* The edit page's two new flows, straight from the tab bar above: the
          Launch page with an alongside tool and a named launch already in it,
          and the ReShade switch. A game with both, so the shapes are visible
          without filling a form first. */}
      {(surface === 'launch' || surface === 'extra' || surface === 'tools' || surface === 'artwork') && (
        <GameEditDialog
          game={PREVIEW_LAUNCH_GAME}
          startOn={surface === 'artwork' ? 'game' : surface}
          onUpdate={() => undefined}
          onClose={() => setSurface('statistics')}
        />
      )}

      {editing && (
        <GameEditDialog game={editing} onUpdate={() => undefined} onClose={() => setEditing(null)} />
      )}

      {surface === 'add' && (
        <AddGameModal
          onClose={() => setSurface('statistics')}
          onAdd={() => undefined}
          onOpenLaunchers={() => undefined}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);
