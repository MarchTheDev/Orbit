import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FolderOpen, Palette, ScrollText } from 'lucide-react';
import type { Game, LibraryView, OtherLauncher, Page, Settings } from './types';
import { APP_VERSION } from './version';
import { coverWidthFromSetting } from './data/coverSize';
import { neighbourPage } from './data/places';
import { useCloudTransfer } from './hooks/useCloudTransfer';
import { useGameMove } from './hooks/useGameMove';
import { useGamepad } from './hooks/useGamepad';
import { useIncomingPrograms } from './hooks/useIncomingPrograms';
import { useLaunchImports } from './hooks/useLaunchImports';
import { useLibrary } from './hooks/useLibrary';
import { useLibraryViews } from './hooks/useLibraryViews';
import { useMetadataLookup } from './hooks/useMetadataLookup';
import { useOverlayLink } from './hooks/useOverlayLink';
import { useProtonReports } from './hooks/useProtonReports';
import { useScrollMemory } from './hooks/useScrollMemory';
import { useSession } from './hooks/useSession';
import { useSync } from './hooks/useSync';
import { useTvMode } from './hooks/useTvMode';
import { useWindowHistory, type Step } from './hooks/useWindowHistory';
import { useWindowPresence } from './hooks/useWindowPresence';
import { useWindowReveal } from './hooks/useWindowReveal';
import {
  backupSave, clearLibrary, dataDir, isNative, logsDir, overlayOpenKind, overlayReadyNotice, quitDespiteCloud,
  revealInExplorer, saveHintsOf, savePlaceOf, sendCloudAfterBackup, setPlaytime,
} from './services/native';
import { openExternal } from './services/desktop';
import { checkForUpdate, type ReleaseInfo } from './services/updates';
import { closeApp, customTitleBar } from './services/windowChrome';
import { backlogMenu, libraryMenu, type GameActions } from './utils/gameMenu';
import { inLibraryShelf, libraryCount, onBacklogPage, onDisk, onJournalPage } from './utils/library';
import { BUILT_IN_VIEWS, queryLibrary } from './utils/libraryQuery';
import { EVERYWHERE, TV, gameScope, padMapFor } from './utils/padMap';
import { desktopOs } from './utils/platform';
import { useReleaseDay } from './hooks/useReleaseDay';
import { getUnreleasedBacklogGames } from './utils/releaseCalendar';
import { moveInOrder } from './utils/reorder';
import { announce } from './utils/toast';
import { listen } from '@tauri-apps/api/event';
import { CloudTransferOrb } from './components/CloudTransferOrb';
import { CommandPalette } from './components/CommandPalette';
import { FolderImport } from './components/imports/FolderImport';
import { MoveProgressOrb } from './components/MoveProgressOrb';
import { LauncherImport } from './components/imports/LauncherImport';
import { Startup } from './components/Startup';
import { SteamImport } from './components/imports/SteamImport';
import { ThemeManagerPage } from './components/ThemeManagerPage';
import { TvMode } from './components/tv/TvMode';
import { Album } from './components/album/Album';
import { Backlog } from './components/backlog/Backlog';
import { Controllers } from './components/controllers/Controllers';
import { GameEditDialog } from './components/detail/GameEditDialog';
import { GamePage } from './components/game/GamePage';
import { Home } from './components/home/Home';
import { Launchers } from './components/launchers/Launchers';
import { Library } from './components/library/Library';
import { Journal } from './components/journal/Journal';
import { AddGameModal } from './components/modals/AddGameModal';
import { MoveDriveModal } from './components/modals/MoveDriveModal';
import { ReleaseDateDialog } from './components/releases/ReleaseDateDialog';
import { Releases } from './components/releases/Releases';
import { Roms } from './components/roms/Roms';
import { Saves } from './components/saves/Saves';
import { Sessions } from './components/sessions/Sessions';
import { Settings as SettingsPage } from './components/settings/Settings';
import { Sidebar } from './components/shell/Sidebar';
import { StartupError } from './components/shell/StartupError';
import { SessionBar, StatusLine } from './components/shell/StatusLine';
import { Toasts } from './components/shell/Toasts';
import { WindowControls } from './components/WindowControls';
import { Sync } from './components/sync/Sync';
import { Statistics } from './components/statistics/Statistics';
import { Storage } from './components/storage/Storage';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { ContextMenu } from './components/ui/ContextMenu';

/** TV mode opens Settings here, since sound is what it is asked for most. */
const SOUND_SECTION = { id: 'orbit-sound' };

const errorText = (error: unknown) => String(error).replace(/^Error:\s*/, '');

/** Put a game on one membership list and take it off the other. */
function membership(on: readonly string[] = [], off: readonly string[] = [], id: string, member: boolean) {
  const without = (list: readonly string[]) => list.filter((item) => item !== id);
  return member ? { on: [...without(on), id], off: without(off) } : { on: without(on), off: [...without(off), id] };
}

export default function App() {
  const {
    games, settings, setSettings, replaceSettings, updateGame, adoptNotes, addGame, addGames, removeGame,
    reload, standAside, flush, resetEverything, ready, startupError, retryStartup,
  } = useLibrary();
  // The current native Linux build has no reliable game-overlay surface.
  // Keep the rest of Orbit available and leave the overlay settings untouched.
  const overlayAvailable = !isNative() || desktopOs() !== 'linux';

  // Where the window is.
  const [page, setPage] = useState<Page>('home');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [text, setText] = useState('');
  /** The console whose games the ROMs page is showing. */
  const [romSystem, setRomSystem] = useState<string | null>(null);
  const [settingsJump, setSettingsJump] = useState<{ id: string } | null>(null);
  /** The controller profile being looked at. */
  const [padScope, setPadScope] = useState(EVERYWHERE);
  const [journalFocus, setJournalFocus] = useState<{ id: string; token: number } | null>(null);
  const [themeManager, setThemeManager] = useState(false);
  const { tv, enterTv, leaveTv } = useTvMode();
  const [tvSettings, setTvSettings] = useState(false);
  /** The opening has finished and taken itself off the screen. */
  const [booted, setBooted] = useState(false);

  // What is open over it.
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; readOnly: boolean } | null>(null);
  const [editing, setEditing] = useState<{ id: string; hideLaunchSettings: boolean } | null>(null);
  const [adding, setAdding] = useState<{ paths: string[] | null } | null>(null);
  const [importing, setImporting] = useState<'folder' | 'steam' | OtherLauncher | null>(null);
  const [importFolder, setImportFolder] = useState<string | null>(null);
  const [moveId, setMoveId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeSteam, setRemoveSteam] = useState(false);
  /** The game whose release date is being set. */
  const [datingId, setDatingId] = useState<string | null>(null);
  const [leavingBacklog, setLeavingBacklog] = useState<Game | null>(null);
  /** The newer release, if one has been found. Settings shows and installs it. */
  const [update, setUpdate] = useState<ReleaseInfo | null>(null);
  const [now, setNow] = useState(Date.now());

  const focused = useWindowPresence(settings);
  const cloud = useCloudTransfer();
  // The move lives here rather than in the dialog that starts it, so a large
  // game can carry on copying while the library is being used.
  const move = useGameMove((gameId, paths) => updateGame(gameId, paths));
  const { enriching, lookUpAdded } = useMetadataLookup(ready, settings, games, updateGame);
  useProtonReports(ready, settings, games, updateGame);
  const library = useLibraryViews(settings, setSettings);
  const dragOver = useIncomingPrograms((paths) => setAdding({ paths }));
  useWindowReveal(settings !== null);
  useLaunchImports({ ready, settings, games, addGames, updateGame });

  /* ------------------------------------------------------------ getting around */

  /** Every way into a page goes through here. */
  const goPage = useCallback((next: Page) => {
    setThemeManager(false);
    setSelectedId(null);
    setPage(next);
  }, []);

  const openSettings = useCallback((section?: string) => {
    goPage('settings');
    setSettingsJump(section ? { id: section } : null);
  }, [goPage]);

  useReleaseDay(games, ready, () => goPage('backlog'));

  const openGame = useCallback((id: string) => {
    setThemeManager(false);
    setSelectedId(id);
  }, []);

  const openStep = useCallback((step: Step) => {
    setPalette(false);
    setThemeManager(false);
    setPage(step.page);
    setSelectedId(step.selectedId);
  }, []);
  useWindowHistory({ page, selectedId }, openStep, !tv);

  const selected = games.find((game) => game.id === selectedId) ?? null;
  const scroller = useRef<HTMLDivElement>(null);
  useScrollMemory(scroller, page, selected !== null);

  // Dialogs belong to the page they were opened from.
  useEffect(() => {
    setAdding(null);
    setEditing(null);
    setImporting(null);
    setMenu(null);
    setRemoveId(null);
    setRemoveSteam(false);
    setMoveId(null);
  }, [page]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setPalette((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ------------------------------------------------------------------- playing */

  /** Re-read the game that ended, and copy its saves if that was asked for. */
  const onSessionEnded = useCallback((gameId: string) => {
    void reload();
    if (!settings?.saves?.auto?.includes(gameId)) return;
    const game = games.find((item) => item.id === gameId);
    if (!game) return;
    void backupSave(game.id, game.title, settings.saves?.dirs?.[game.id] ?? null, saveHintsOf(game), savePlaceOf(game, settings))
      .then(() => {
        announce({ text: `Backed up ${game.title}` });
        return sendCloudAfterBackup(settings.saves, settings.saves?.backupRoot, [
          { id: game.id, title: game.title, publisher: game.meta?.developer ?? null },
        ]).catch((error) => {
          announce({ text: `The copy is on this PC. The cloud did not take it. ${errorText(error)}`, tone: 'error' });
        });
      })
      .catch((error) => announce({ text: errorText(error), tone: 'error' }));
  }, [reload, settings, games]);

  const { session, play, stop, runCompanion, runAlternative, busy, notice, error } = useSession(onSessionEnded);
  /** The buttons in force: everywhere, then TV mode, then the game in front. */
  const pad = useMemo(() => {
    const inFront = session?.gameId ?? (tv ? null : selectedId);
    const scopes = [...(tv ? [TV] : []), ...(inFront ? [gameScope(inFront)] : [])];
    return { map: padMapFor(settings?.controller, scopes), names: settings?.controller?.names ?? 'xbox' } as const;
  }, [settings?.controller, session?.gameId, tv, selectedId]);
  useGamepad(pad.map);
  useOverlayLink({ overlayAvailable, settings, setSettings, booted, session, openSettings });

  const sync = useSync({ ready, games, settings, setSettings, standAside, playing: session !== null, onOpen: () => goPage('sync') });

  // The clock only ticks while something runs.
  useEffect(() => {
    if (!session) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [session]);

  // The database only has the sessions that have finished, so the running one
  // is added on here. That is what makes a total climb while a game is played.
  const liveSecs = session ? Math.max(0, Math.floor((now - session.startedAtMs) / 1000)) : 0;
  const played = useMemo(
    () => (session && liveSecs > 0
      ? games.map((game) => (game.id === session.gameId ? { ...game, playSecs: game.playSecs + liveSecs } : game))
      : games),
    [games, session, liveSecs],
  );

  /** A game that was started is being played, whichever way it was started. */
  const markPlayed = (game: Game) => {
    window.dispatchEvent(new Event('orbit-journal-changed'));
    updateGame(game.id, {
      lastPlayed: new Date().toISOString(),
      status: game.status === 'backlog' ? 'playing' : game.status,
    });
  };

  /** Start a game, and say whether it did. */
  const startGame = async (game: Game): Promise<boolean> => {
    if (session?.gameId === game.id) return false;
    // A launch setting changed a second ago has to be on disk before the
    // session reads it back, or the old one is what starts.
    await flush();
    const started = await play(game.id);
    if (!started) return false;
    const launchedFromOrbit = game.launch.kind !== 'none' && (!started.manual || game.launch.kind === 'steam');
    if (overlayAvailable && launchedFromOrbit && settings?.overlay?.enabled !== false && settings?.overlay?.readyNotice !== false) {
      const fallbackNotice = () => announce({ text: 'Overlay deployed in Orbit' });
      if (isNative()) void overlayReadyNotice().catch(fallbackNotice);
      else fallbackNotice();
    }
    markPlayed(game);
    return true;
  };

  /**
   * Start a ROM, which makes it a game in the library the first time, so its
   * hours, notes and rating have somewhere to live. One that would not start
   * is taken off again.
   */
  const startRom = async (game: Game) => {
    if (session) return;
    const isNew = !games.some((item) => item.id === game.id);
    const id = isNew ? addGame(game) : game.id;
    // One another PC already told us about has a history, so it stays.
    if (!(await startGame({ ...game, id })) && isNew && id === game.id) removeGame(id);
  };

  const startAnotherWay = async (game: Game, run: typeof runCompanion, index: number) => {
    if (session) return;
    await flush();
    if (await run(game.id, index)) markPlayed(game);
  };

  /* ------------------------------------------------------------------- changing */

  const toggleFavorite = (id: string) => {
    const game = games.find((candidate) => candidate.id === id);
    if (game) updateGame(id, { favorite: !game.favorite });
  };

  const setBacklogMembership = (id: string, member: boolean) => {
    setSettings((current) => {
      const { on, off } = membership(current.backlogOn, current.backlogOff, id, member);
      return { backlogOn: on, backlogOff: off };
    });
  };

  const setJournalMembership = (id: string, member: boolean) => {
    const game = games.find((item) => item.id === id);
    if (member && (!game || !inLibraryShelf(game))) return;
    setSettings((current) => {
      const { on, off } = membership(current.journalOn, current.journalOff, id, member);
      return { journalOn: on, journalOff: off };
    });
  };

  const removeGames = (ids: string[]) => {
    for (const id of ids) removeGame(id);
    setSelectedId((current) => (current && ids.includes(current) ? null : current));
  };

  /** Take a game off the Backlog, or delete it when a plan is all it was. */
  const leaveBacklog = (game: Game) => {
    if (!inLibraryShelf(game)) {
      removeGames([game.id]);
      return;
    }
    setBacklogMembership(game.id, false);
    setSelectedId((current) => (current === game.id ? null : current));
  };

  const visible = useMemo(
    () => queryLibrary(played, library.query, text, settings?.sortOrder),
    [played, library.query, text, settings?.sortOrder],
  );

  /**
   * Move a game to where another one is.
   *
   * The whole order is written out rather than a swap, so what is stored is
   * exactly what was seen. Games outside the open view keep their place.
   */
  const reorder = useCallback((fromId: string, toId: string, after: boolean) => {
    const ids = moveInOrder(visible.map((game) => game.id), fromId, toId, after);
    const shown = new Set(ids);
    setSettings((current) => ({ sortOrder: [...ids, ...(current.sortOrder ?? []).filter((id) => !shown.has(id))] }));
  }, [visible, setSettings]);

  const openAdd = () => setAdding({ paths: null });
  const openFolderImport = (folder = settings?.scanPath?.trim() || null) => {
    setImportFolder(folder);
    setImporting('folder');
  };
  const openLauncherImport = (launcher: 'Steam' | OtherLauncher) => setImporting(launcher === 'Steam' ? 'steam' : launcher);
  /** Bringing games in from the Add dialog finishes what it was opened for. */
  const importGames = (incoming: Game[]) => {
    addGames(incoming);
    setAdding(null);
  };

  const addOne = (game: Game, fetchDetails: boolean) => {
    const id = addGame(game);
    announce({ text: `${game.title} added`, brief: true, actions: [{ label: 'Open', onSelect: () => openGame(id) }] });
    void lookUpAdded({ ...game, id }, fetchDetails);
  };

  /* ----------------------------------------------------------------- listening */

  useEffect(() => {
    if (!isNative()) return;
    const stopping = listen<{ gameId?: string; notes?: string }>('playthrough-notes', ({ payload }) => {
      if (payload?.gameId && typeof payload.notes === 'string') adoptNotes(payload.gameId, payload.notes);
    });
    return () => void stopping.then((unlisten) => unlisten()).catch(() => undefined);
  }, [adoptNotes]);

  // Look for a newer version once, a few seconds late on purpose: the library
  // and the session clock matter more, and being offline is not news.
  useEffect(() => {
    if (!ready || settings?.updateCheck === false) return;
    let alive = true;
    const timer = setTimeout(() => {
      void checkForUpdate(undefined, settings?.updatePrerelease === true).then((found) => {
        if (!alive || !found) return;
        setUpdate(found);
        announce({
          text: `Orbit ${found.version} is out. This is ${APP_VERSION}.`,
          sticky: true,
          actions: [
            { label: 'Go to settings', onSelect: () => openSettings('orbit-updates') },
            { label: 'Release notes', onSelect: () => void openExternal(found.url) },
            { label: 'Later', onSelect: () => undefined },
          ],
        });
      });
    }, 3000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ready, settings?.updateCheck, settings?.updatePrerelease, openSettings]);

  // Right click, from one place. Everything a game is drawn with carries
  // `data-orbit-game`, so the element under the pointer says which game it is.
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const element = (event.target as HTMLElement | null)?.closest?.('[data-orbit-game]');
      const id = element?.getAttribute('data-orbit-game');
      if (!element || !id) return;
      event.preventDefault();
      setMenu({ x: event.clientX, y: event.clientY, id, readOnly: element.hasAttribute('data-orbit-no-move') });
    };
    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, []);

  /** The game a controller starts when none is chosen. */
  const lastPlayed = useMemo(
    () => played
      .filter((game) => !game.planned && !game.hidden)
      .reduce<Game | null>((best, game) => (!best || (game.lastPlayed ?? '') > (best.lastPlayed ?? '') ? game : best), null),
    [played],
  );

  // The two that mean the same on the desktop and in TV mode.
  useEffect(() => {
    const onTv = () => void (tv ? leaveTv() : enterTv());
    const onSettings = () => (tv ? setTvSettings(true) : openSettings());
    window.addEventListener('orbit-pad-tv', onTv);
    window.addEventListener('orbit-pad-settings', onSettings);
    return () => {
      window.removeEventListener('orbit-pad-tv', onTv);
      window.removeEventListener('orbit-pad-settings', onSettings);
    };
  });

  // Everything else a button can do. TV mode answers its own.
  useEffect(() => {
    if (tv) return;
    /** The game under the ring, or the one that is open. */
    const inFront = () => {
      const tile = document.activeElement?.closest<HTMLElement>('[data-orbit-game]') ?? null;
      const id = tile?.getAttribute('data-orbit-game') ?? selectedId;
      return { tile, game: games.find((game) => game.id === id) ?? null };
    };
    const onPlay = () => {
      if (session) {
        void stop();
        return;
      }
      const { tile, game: picked } = inFront();
      // A ROM that has never been played is not a game yet. Pressing it is.
      if (tile && !picked) {
        tile.click();
        return;
      }
      const starting = picked ?? lastPlayed;
      if (starting) void startGame(starting);
    };
    const onBack = () => {
      if (selectedId) setSelectedId(null);
      else if (page !== 'home') goPage('home');
    };
    const onPage = (event: Event) => {
      // An open game keeps the shoulder buttons for its own tabs.
      if (selectedId) return;
      goPage(neighbourPage(page, (event as CustomEvent<string>).detail === 'left' ? 'left' : 'right'));
    };
    const listeners: [string, (event: Event) => void][] = [
      ['orbit-pad-search', () => setPalette(true)],
      ['orbit-pad-play', onPlay],
      ['orbit-pad-back', onBack],
      ['orbit-pad-page', onPage],
      ['orbit-pad-details', () => {
        const { game } = inFront();
        if (game) openGame(game.id);
      }],
      ['orbit-pad-favorite', () => {
        const { game } = inFront();
        if (game) toggleFavorite(game.id);
      }],
    ];
    for (const [name, run] of listeners) window.addEventListener(name, run);
    return () => {
      for (const [name, run] of listeners) window.removeEventListener(name, run);
    };
  });

  /* ------------------------------------------------------------------- drawing */

  if (startupError) return <StartupError error={startupError} onRetry={retryStartup} />;

  // Nothing can be drawn until the settings have loaded, which also decides the
  // theme. While that happens the opening is on screen.
  if (!settings) {
    return (
      <>
        {!booted && <Startup onDone={() => setBooted(true)} />}
        <div className="h-full bg-bg" />
      </>
    );
  }

  const gameActions: GameActions = {
    open: openGame,
    edit: (id, hideLaunchSettings = false) => setEditing({ id, hideLaunchSettings }),
    update: updateGame,
    start: (game) => void startGame(game),
    stop: () => void stop(),
    move: setMoveId,
    reveal: (folder) => void revealInExplorer(folder),
    remove: setRemoveId,
    leaveBacklog: setLeavingBacklog,
    setDate: setDatingId,
  };
  const menuFor = (game: Game, options: { opened?: boolean; readOnly?: boolean } = {}) => (
    page === 'backlog' || page === 'releases'
      ? backlogMenu(game, gameActions, options)
      : libraryMenu(game, gameActions, { ...options, running: session?.gameId === game.id })
  );

  const byId = (id: string | null | undefined) => games.find((game) => game.id === id) ?? null;
  const menuGame = byId(menu?.id);
  const editingGame = byId(editing?.id);
  const movingGame = byId(moveId);
  const removing = byId(removeId);
  const dating = byId(datingId);
  const steamIds = games.filter((game) => game.launch.kind === 'steam').map((game) => game.id);
  const journalGames = () => games.filter((game) => onJournalPage(game, settings.syncJournal !== false, settings.journalOn ?? [], settings.journalOff ?? []));

  const settingsView = (section: { id: string } | null, navigate: (page: Page) => void) => (
    <SettingsPage
      settings={settings}
      setSettings={setSettings}
      replaceSettings={replaceSettings}
      onNavigate={navigate}
      onOpenThemeManager={() => {
        setTvSettings(false);
        setThemeManager(true);
        if (tv) void leaveTv();
      }}
      onClearLibrary={() => void clearLibrary().then(() => location.reload())}
      onReset={resetEverything}
      onLibraryChanged={() => void reload()}
      update={update}
      onFoundUpdate={setUpdate}
      section={section}
    />
  );

  /** Everything that opens over the app, on the desktop and in TV mode alike. */
  const dialogs = (
    <>
      {editingGame && editing && (
        <GameEditDialog
          game={editingGame}
          onUpdate={(patch) => updateGame(editingGame.id, patch)}
          saveDir={settings.saves?.dirs?.[editingGame.id] ?? ''}
          onSaveDir={(path) => setSettings((current) => ({ saves: { ...current.saves, dirs: { ...current.saves?.dirs, [editingGame.id]: path } } }))}
          hideLaunchSettings={editing.hideLaunchSettings}
          onClose={() => setEditing(null)}
        />
      )}
      {dating && (
        <ReleaseDateDialog
          game={dating}
          onClose={() => setDatingId(null)}
          onSave={(meta) => {
            updateGame(dating.id, { meta });
            setDatingId(null);
          }}
        />
      )}
      {adding && (
        <AddGameModal
          initialPaths={adding.paths}
          onOpenLaunchers={() => {
            setAdding(null);
            goPage('launchers');
          }}
          onClose={() => setAdding(null)}
          onAdd={addOne}
        />
      )}
      {importing === 'folder' ? (
        <FolderImport
          existing={games}
          initialFolder={importFolder}
          fetchMetadata={settings.fetchMetadata}
          onAdd={importGames}
          onUpdate={updateGame}
          onClose={() => setImporting(null)}
        />
      ) : importing === 'steam' ? (
        <SteamImport
          existing={games}
          fetchMeta={settings.fetchMetadata}
          from={page === 'backlog' ? 'backlog' : 'library'}
          onAdd={importGames}
          onUpdate={updateGame}
          onRemoveSteam={() => setRemoveSteam(true)}
          onClose={() => setImporting(null)}
          steamPath={settings.steamPath}
          onSteamPath={(steamPath) => setSettings({ steamPath })}
        />
      ) : importing && (
        <LauncherImport
          existing={games}
          launcher={importing}
          path={settings.launcherPaths?.[importing]}
          fetchArtwork={settings.fetchMetadata !== false}
          onPath={(picked) => setSettings({ launcherPaths: { ...settings.launcherPaths, [importing]: picked } })}
          onAdd={importGames}
          onClose={() => setImporting(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.title}?`}
          description="This removes the game's Orbit entry, notes and session history. The installed game and its files on disk are not touched."
          confirmLabel="Remove from Orbit"
          onCancel={() => setRemoveId(null)}
          onConfirm={() => {
            removeGames([removing.id]);
            setRemoveId(null);
          }}
        />
      )}
      {leavingBacklog && (
        <ConfirmDialog
          title={`Remove ${leavingBacklog.title} from the Backlog?`}
          description={inLibraryShelf(leavingBacklog)
            ? 'The game will leave the Backlog but remain in your Library with its files, sessions and notes.'
            : 'This deletes only the planned Backlog entry. It does not affect any Library game.'}
          confirmLabel="Remove from Backlog"
          onCancel={() => setLeavingBacklog(null)}
          onConfirm={() => {
            leaveBacklog(leavingBacklog);
            setLeavingBacklog(null);
          }}
        />
      )}
      {removeSteam && steamIds.length > 0 && (
        <ConfirmDialog
          title={`Remove ${steamIds.length} Steam ${steamIds.length === 1 ? 'game' : 'games'}?`}
          description="This removes the selected Steam entries from Orbit, including their session history and notes. The games installed by Steam and all launcher data remain untouched."
          confirmLabel="Remove from Orbit"
          onCancel={() => setRemoveSteam(false)}
          onConfirm={() => {
            removeGames(steamIds);
            setRemoveSteam(false);
            announce({ text: `Removed ${steamIds.length} ${steamIds.length === 1 ? 'game' : 'games'} that came from Steam` });
          }}
        />
      )}
      {cloud.closing && (
        <ConfirmDialog
          title="A cloud copy is still running"
          description={cloud.closing === 'restore'
            ? 'Orbit is restoring a backup from the cloud. Closing now can leave a save half-written.'
            : 'Orbit is sending a backup to the cloud. Closing now can leave that copy unfinished.'}
          confirmLabel="Close anyway"
          cancelLabel="Keep Orbit open"
          onCancel={cloud.keepOpen}
          onConfirm={() => {
            cloud.keepOpen();
            void quitDespiteCloud();
          }}
        />
      )}
    </>
  );

  // TV mode is the whole window, not a panel over it: the app's own shell is
  // not drawn at all, so nothing behind it can take focus from the controller.
  if (tv) {
    return (
      <>
        <TvMode
          pad={pad}
          games={played}
          runningId={session?.gameId ?? null}
          sound={settings.sound}
          setSound={(sound) => setSettings({ sound })}
          onPlay={(game) => void startGame(game)}
          onStop={() => void stop()}
          onExit={() => void leaveTv()}
          onOpenSettings={() => setTvSettings(true)}
          onAddGame={openAdd}
          onEditGame={(game) => gameActions.edit(game.id)}
          onToggleFavorite={toggleFavorite}
          onRate={(id, myRating) => gameActions.update(id, { myRating })}
          onPower={() => void leaveTv().then(() => closeApp())}
        />
        {tvSettings && (
          <div
            className="orbit-tv-config"
            role="dialog"
            aria-modal="true"
            aria-label="Orbit settings"
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || event.defaultPrevented) return;
              event.preventDefault();
              event.stopPropagation();
              setTvSettings(false);
            }}
          >
            <div className="mx-auto max-w-7xl">
              <button type="button" autoFocus className="orbit-btn-plain float-right" onClick={() => setTvSettings(false)}>Close</button>
              {settingsView(SOUND_SECTION, () => setTvSettings(false))}
            </div>
          </div>
        )}
        {dialogs}
      </>
    );
  }

  const backlogOn = settings.backlogOn ?? [];
  const backlogOff = settings.backlogOff ?? [];
  const upcoming = getUnreleasedBacklogGames(games, settings.syncBacklog === true, backlogOn, backlogOff);
  const counts: Partial<Record<Page, number>> = {
    library: libraryCount(games),
    backlog: games.filter((game) => game.planned || onBacklogPage(game, settings.syncBacklog === true, backlogOn, backlogOff)).length,
    releases: upcoming.length,
  };

  const openGenre = (genre: string) => {
    goPage('library');
    setText('');
    library.openView(BUILT_IN_VIEWS[0], { genre });
  };

  const drawPage = () => {
    switch (page) {
      case 'home': return (
        <Home
          games={played}
          upcoming={settings.showBacklogCalendar === false ? [] : upcoming}
          runningId={session?.gameId ?? null}
          showArtwork={settings.adaptiveBackground !== false}
          onPlay={(game) => void startGame(game)}
          onStop={() => void stop()}
          onOpen={openGame}
          onNavigate={goPage}
          onAdd={openAdd}
          onSystem={(system) => {
            setRomSystem(system);
            goPage('roms');
          }}
        />
      );
      case 'roms': return (
        <Roms
          library={played}
          chosen={romSystem}
          onChoose={setRomSystem}
          showArt={settings.fetchMetadata !== false && settings.metadataSources?.some((source) => source.id === 'libretro' && source.enabled) !== false}
          onPlay={(game) => void startRom(game)}
          onOpen={openGame}
        />
      );
      case 'settings': return settingsView(settingsJump, goPage);
      case 'backlog': return (
        <Backlog
          games={played}
          onOpen={openGame}
          onStatus={(id, status) => updateGame(id, { status })}
          onAdd={(game) => addGames([game])}
          onUpdate={updateGame}
          onRemove={removeGame}
          lookUp={settings.fetchMetadata}
          // Off by default: a game added to the library by hand stays there,
          // and only crosses over to this page when asked for.
          syncLibrary={settings.syncBacklog === true}
          backlogOn={backlogOn}
          backlogOff={backlogOff}
          onMembership={setBacklogMembership}
          myOrder={settings.backlogOrder}
          setMyOrder={(backlogOrder) => setSettings({ backlogOrder })}
        />
      );
      case 'releases': return (
        <Releases
          games={played}
          upcoming={upcoming}
          lookUp={settings.fetchMetadata}
          onAdd={(game) => addGames([game])}
          onUpdate={updateGame}
          onSetDate={setDatingId}
        />
      );
      case 'statistics': return <Statistics games={played} onOpenGame={openGame} />;
      case 'sessions': return <Sessions games={games} onChanged={() => void reload()} onOpenGame={openGame} />;
      case 'logs': return (
        <Journal
          games={journalGames()}
          allGames={games}
          onMembership={setJournalMembership}
          onUpdate={updateGame}
          onEditGame={(id) => gameActions.edit(id)}
          onOpenGame={openGame}
          focusRequest={journalFocus}
          order={settings.logOrder ?? []}
          onOrder={(logOrder) => setSettings({ logOrder })}
        />
      );
      case 'album': return <Album games={games} />;
      case 'storage': return (
        <Storage
          // Storage is about files, so it counts only the games that have some.
          games={games.filter((game) => onDisk(game) && game.launch.kind !== 'rom')}
          folders={settings.libraryFolders}
          setFolders={(libraryFolders) => setSettings({ libraryFolders })}
          onOpen={openGame}
          onMove={setMoveId}
          onImport={openFolderImport}
        />
      );
      case 'launchers': return (
        <Launchers
          games={games}
          settings={settings}
          setSettings={setSettings}
          onImport={openLauncherImport}
          onScanFolder={() => openFolderImport()}
          onAdd={openAdd}
        />
      );
      case 'controllers': return (
        <Controllers
          games={games}
          controller={settings.controller}
          onChange={(controller) => setSettings({ controller })}
          scope={padScope}
          onScope={setPadScope}
        />
      );
      case 'sync': return (
        <Sync
          settings={settings}
          onChange={(patch) => setSettings((current) => ({ sync: { ...current.sync, ...patch } }))}
          state={sync}
          onNavigate={goPage}
        />
      );
      case 'saves': return <Saves games={games} settings={settings} setSettings={setSettings} />;
      default: return (
        <Library
          games={visible}
          allGames={games}
          text={text}
          onText={setText}
          query={library.query}
          onQuery={library.change}
          views={library.views}
          savedViews={library.saved}
          activeView={library.active}
          onOpenView={(view: LibraryView) => library.openView(view)}
          onSaveView={library.save}
          onUpdateView={library.update}
          onDeleteView={library.remove}
          coverWidth={coverWidthFromSetting(settings.coverScale)}
          onCoverWidth={(coverScale) => setSettings({ coverScale })}
          runningId={session?.gameId ?? null}
          actions={{
            onOpen: openGame,
            onPlay: (game) => void startGame(game),
            onStop: () => void stop(),
            onEdit: (id) => gameActions.edit(id),
            onToggleFavorite: toggleFavorite,
          }}
          onAdd={openAdd}
          onImportSteam={() => setImporting('steam')}
          onReorder={library.query.sort === 'manual' ? reorder : undefined}
          onChangeMany={(changes) => {
            for (const change of changes) updateGame(change.id, change.patch);
          }}
          onRemoveMany={removeGames}
        />
      );
    }
  };

  const setSound = (sound: Settings['sound']) => setSettings({ sound });
  const opening = !booted && settings.startupAnimation !== false;
  const revealFolder = async (find: () => Promise<string | null>) => {
    const folder = await find();
    if (folder) await revealInExplorer(folder);
  };

  return (
    <>
      {opening && <Startup onDone={() => setBooted(true)} />}
      {/* The entrance is opacity only: a transform here would become what every
          fixed element is measured against. `orbit-idle` stops the decorative
          loops while a game has the window. */}
      <div
        className={`${opening ? 'orbit-enter ' : ''}orbit-app${focused ? '' : ' orbit-idle'}`}
        data-session={session ? '' : undefined}
      >
        <Sidebar
          page={page}
          counts={counts}
          onNavigate={goPage}
          showMusic={settings.topbarMusic !== false}
          showBars={settings.musicBars !== false}
          onOpenPalette={() => setPalette(true)}
          sound={settings.sound}
          setSound={setSound}
          onOpenSoundSettings={() => openSettings('orbit-sound')}
          onTv={enterTv}
        />
        {customTitleBar && (
          <div className="orbit-titlebar" data-tauri-drag-region>
            <WindowControls />
          </div>
        )}

        <div ref={scroller} className="orbit-scroll">
            {themeManager ? (
              <main className="orbit-main">
                <ThemeManagerPage settings={settings} setSettings={setSettings} onBack={() => setThemeManager(false)} />
              </main>
            ) : (
              <>
                {/* The page stays in place behind an open game, so its search,
                    its selection and its scroll are all there on the way back. */}
                <main key={page} className="orbit-main orbit-tab-enter" hidden={selected !== null}>{drawPage()}</main>
                {selected && (
                  <GamePage
                    key={selected.id}
                    game={selected}
                    context={page === 'backlog' ? 'backlog' : 'library'}
                    session={session}
                    now={now}
                    showArtwork={settings.adaptiveBackground !== false}
                    menu={menuFor(selected, { opened: true })}
                    onEdit={() => gameActions.edit(selected.id, page === 'backlog')}
                    onUpdate={(patch) => updateGame(selected.id, patch)}
                    onSetPlaytime={async (totalSecs) => {
                      await setPlaytime(selected.id, totalSecs);
                      await reload();
                    }}
                    onPlay={() => void startGame(selected)}
                    onStop={() => void stop()}
                    onRunLaunch={(index) => void startAnotherWay(selected, runAlternative, index)}
                    onRunCompanion={(index) => void startAnotherWay(selected, runCompanion, index)}
                    onFindOnSteam={() => setImporting('steam')}
                    ownButtons={settings.controller?.maps?.[gameScope(selected.id)] !== undefined}
                    onButtons={() => {
                      setPadScope(gameScope(selected.id));
                      goPage('controllers');
                    }}
                    onChanged={() => void reload()}
                    onBack={() => setSelectedId(null)}
                  />
                )}
              </>
            )}
        </div>

        {dragOver && !adding && (
          <div className="orbit-dropzone">
            <div>
              <h2>Drop to add</h2>
              <p>A game program, or a folder full of them</p>
            </div>
          </div>
        )}
        {session && <SessionBar session={session} now={now} onOpen={() => openGame(session.gameId)} onStop={() => void stop()} />}
        <StatusLine error={error} starting={busy && !session ? notice ?? 'Starting…' : null} lookingUp={enriching} />
        <Toasts />

        {dialogs}
        {menu && menuGame && (
          <ContextMenu x={menu.x} y={menu.y} items={menuFor(menuGame, { readOnly: menu.readOnly })} onClose={() => setMenu(null)} />
        )}
        {movingGame && (
          <MoveDriveModal
            game={movingGame}
            folders={settings.libraryFolders}
            onClose={() => setMoveId(null)}
            job={move.job}
            onStartMove={(game, toFolder, libraryFolders) => void move.start(game, toFolder, libraryFolders)}
            onMinimize={() => setMoveId(null)}
          />
        )}
        {move.job && moveId !== move.job.gameId && <MoveProgressOrb job={move.job} onOpen={setMoveId} onDismiss={move.dismiss} />}
        {cloud.job && <CloudTransferOrb job={cloud.job} lift={!!move.job && moveId !== move.job.gameId} />}

        <CommandPalette
          open={palette}
          games={games}
          customThemes={settings.customThemes ?? []}
          currentThemeId={settings.theme}
          onClose={() => setPalette(false)}
          onPage={goPage}
          onGame={openGame}
          onEditGame={(id) => gameActions.edit(id)}
          onToggleFavorite={toggleFavorite}
          onUpdateGame={updateGame}
          onRevealGame={(game) => {
            const target = game.installDir ?? game.exePath;
            if (target) void revealInExplorer(target);
          }}
          onOpenJournal={(id) => {
            setJournalMembership(id, true);
            setJournalFocus((current) => ({ id, token: (current?.token ?? 0) + 1 }));
            goPage('logs');
          }}
          onSettings={() => openSettings()}
          onSettingsSection={openSettings}
          onSelectTheme={(theme) => setSettings({ theme })}
          onAdd={openAdd}
          onAddFolder={() => openFolderImport()}
          onTv={enterTv}
          runningId={session?.gameId ?? null}
          onStop={() => void stop()}
          onPlay={(id) => {
            const game = byId(id);
            if (game) void startGame(game);
          }}
          onGenre={openGenre}
          extra={[
            { id: 'import-steam', label: 'Import from Steam', hint: 'Your installed Steam games', Icon: Download, group: 'Actions', run: () => setImporting('steam') },
            { id: 'themes', label: 'Themes', hint: 'Colors, type and wallpapers', Icon: Palette, group: 'Actions', run: () => setThemeManager(true) },
            { id: 'settings-logs', label: 'Watch the app log', hint: 'What Orbit has been doing', Icon: ScrollText, group: 'Actions', run: () => openSettings('orbit-logs') },
            { id: 'folder-captures', label: 'Open the captures folder', hint: 'Screenshots, recordings and replays', Icon: FolderOpen, group: 'Files', run: () => void overlayOpenKind('screenshots') },
            { id: 'folder-data', label: "Open Orbit's data folder", hint: 'Where the library and saves live', Icon: FolderOpen, group: 'Files', run: () => void revealFolder(dataDir) },
            { id: 'folder-logs', label: 'Open the logs folder', hint: 'The files the app writes', Icon: FolderOpen, group: 'Files', run: () => void revealFolder(logsDir) },
          ]}
        />
      </div>
    </>
  );
}
