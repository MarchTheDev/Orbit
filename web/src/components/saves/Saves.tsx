import { useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { ArchiveRestore, CloudDownload, CloudUpload, Ellipsis, Eye, EyeOff, FolderOpen, GripVertical, HardDriveDownload } from 'lucide-react';
import type { Game, Settings } from '../../types';
import { isNative, restoreCloudText, revealInExplorer, type CloudAccount } from '../../services/native';
import { pickFolder } from '../../services/desktop';
import { useDragReorder } from '../../hooks/useDragReorder';
import { useSaveBackups } from '../../hooks/useSaveBackups';
import { cn } from '../../utils/cn';
import { takePlace } from '../../utils/reorder';
import { datedCopies, keepHiddenSlots, savesInOrder } from '../../utils/saveList';
import type { SetSettings } from '../settings/parts';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { Cover } from '../ui/Cover';
import { HeadStat, PageHead } from '../ui/Page';
import { Switch } from '../ui/Switch';
import { CloudPanel } from './CloudPanel';
import { SaveDialog } from './SaveDialog';

/** A menu for one game, or for the whole page when no game is named. */
interface OpenMenu {
  x: number;
  y: number;
  gameId: string | null;
}

/** Every game with the state of its save copies, and what can be done to them. */
export function Saves({ games, settings, setSettings }: { games: Game[]; settings: Settings; setSettings: SetSettings }) {
  const saves = useSaveBackups(games, settings, setSettings);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<{ games: Game[]; cloud: CloudAccount | null } | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const saved = settings.saves;
  const auto = saved?.auto ?? [];
  const native = isNative();
  const { clouds, nameOf } = saves;
  const change = (patch: (current: NonNullable<Settings['saves']>) => Settings['saves']) =>
    setSettings((current) => ({ saves: patch(current.saves ?? {}) }));

  const rows = useMemo(() => savesInOrder(games, saved?.order), [games, saved?.order]);
  const hiddenIds = useMemo(() => {
    const known = new Set(games.map((game) => game.id));
    return (saved?.hidden ?? []).filter((id) => known.has(id));
  }, [games, saved?.hidden]);
  const shown = showHidden ? rows : rows.filter((game) => !hiddenIds.includes(game.id));

  const { bind, dragging } = useDragReorder(
    (fromId, toId) => {
      const visible = takePlace(shown.map((game) => game.id), fromId, toId);
      const order = showHidden ? visible : keepHiddenSlots(rows.map((game) => game.id), visible, hiddenIds);
      change((current) => ({ ...current, order }));
    },
    { container: list, onto: true },
  );

  const toggle = (key: 'auto' | 'hidden', id: string, on: boolean) =>
    change((current) => {
      const rest = (current[key] ?? []).filter((item) => item !== id);
      return { ...current, [key]: on ? [...rest, id] : rest };
    });

  const openMenu = (event: MouseEvent<HTMLElement>, gameId: string | null) => {
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    // A press from the keyboard has no place of its own, so the button gives it one.
    setMenu(event.type === 'contextmenu' && event.clientX ? { x: event.clientX, y: event.clientY, gameId } : { x: box.left, y: box.bottom + 4, gameId });
  };

  /** Sending and restoring, for one game or for all of them. */
  const cloudItems = (list: Game[]): MenuItem[] => {
    const idle = native && saves.busy === null;
    if (clouds.length === 0) return [{ label: 'Add a cloud in Settings to send copies away', disabled: true }];
    if (clouds.length === 1) {
      return [
        { label: 'Send to the cloud', icon: CloudUpload, disabled: !idle, onSelect: () => void saves.send(list, clouds[0]) },
        { label: 'Restore from the cloud', icon: CloudDownload, disabled: !idle, onSelect: () => setRestoring({ games: saves.withFolder(list), cloud: clouds[0] }) },
      ];
    }
    return [
      { kind: 'label', label: 'Send to' },
      { label: 'The clouds you ticked', icon: CloudUpload, disabled: !idle, onSelect: () => void saves.send(list, 'chosen') },
      ...clouds.map((cloud) => ({ label: nameOf(cloud), icon: CloudUpload, disabled: !idle, onSelect: () => void saves.send(list, cloud) })),
      { kind: 'label', label: 'Restore from' },
      ...clouds.map((cloud) => ({ label: nameOf(cloud), icon: CloudDownload, disabled: !idle, onSelect: () => setRestoring({ games: saves.withFolder(list), cloud }) })),
    ];
  };

  const gameItems = (game: Game): MenuItem[] => {
    const idle = native && saves.busy === null;
    const hidden = hiddenIds.includes(game.id);
    const dir = saves.dirs[game.id];
    return [
      { kind: 'label', label: game.title },
      { label: 'Back up now', icon: HardDriveDownload, disabled: !idle, onSelect: () => void saves.backUp(game) },
      { label: 'Restore the newest copy', icon: ArchiveRestore, disabled: !idle, onSelect: () => setRestoring({ games: [game], cloud: null }) },
      { label: 'Save folder and copies', icon: FolderOpen, onSelect: () => setDetailId(game.id) },
      { label: 'Open the save folder', icon: FolderOpen, disabled: !dir, onSelect: () => void revealInExplorer(dir) },
      { kind: 'sep' },
      ...cloudItems([game]),
      { kind: 'sep' },
      { label: hidden ? 'Show in this list' : 'Hide from this list', icon: hidden ? Eye : EyeOff, onSelect: () => toggle('hidden', game.id, !hidden) },
    ];
  };

  const pageItems = (): MenuItem[] => [
    ...cloudItems(shown),
    { kind: 'sep' },
    { label: 'Open the backup folder', icon: FolderOpen, disabled: !saves.root, onSelect: () => void revealInExplorer(saves.root) },
    {
      label: 'Keep backups somewhere else',
      icon: FolderOpen,
      disabled: !native,
      onSelect: () => void pickFolder('Where should save copies be kept?', saved?.backupRoot || undefined).then((backupRoot) => backupRoot && change((current) => ({ ...current, backupRoot }))),
    },
    ...(saved?.backupRoot ? [{ label: "Use Orbit's own folder", icon: FolderOpen, onSelect: () => change((current) => ({ ...current, backupRoot: '' })) }] : []),
    ...(hiddenIds.length > 0
      ? [{ kind: 'sep' as const }, { label: showHidden ? 'Hide them again' : `Show ${hiddenIds.length} hidden`, icon: showHidden ? EyeOff : Eye, onSelect: () => setShowHidden(!showHidden) }]
      : []),
  ];

  const byId = (id: string | null | undefined) => games.find((game) => game.id === id) ?? null;
  const detail = byId(detailId);
  const menuGame = byId(menu?.gameId);

  /** What the row says under the title: its folder, or why there is none. */
  const folderLine = (id: string) => saves.dirs[id] || (saves.searching(id) ? 'Looking for the save folder' : 'No save folder found');

  const askText = restoring
    ? restoring.cloud
      ? restoreCloudText(restoring.games.map((game) => game.title), nameOf(restoring.cloud))
      : { title: `Restore ${restoring.games[0].title}?`, description: 'The newest copy replaces the files in the save folder now. The copy itself is kept.' }
    : null;

  return (
    <div className="orbit-page">
      <PageHead
        title="Saves"
        meta={rows.length > 0 && (
          <>
            <HeadStat value={shown.length} label={shown.length === 1 ? 'game' : 'games'} />
            <HeadStat value={auto.length} label="backed up after each session" />
          </>
        )}
      >
        <CloudPanel settings={settings} setSettings={setSettings} games={games} />
        <button type="button" className="orbit-btn-solid" disabled={!native || saves.busy !== null || shown.length === 0} onClick={() => void saves.backUpAll(shown)}>
          <HardDriveDownload /> {saves.busy === 'all' ? 'Backing up' : 'Back up everything'}
        </button>
        <button type="button" className="orbit-iconbtn" aria-label="More for all saves" title="More" aria-haspopup="menu" onClick={(event) => openMenu(event, null)}><Ellipsis /></button>
      </PageHead>

      {saves.problem && !detail && <p role="alert" className="orbit-setproblem">{saves.problem}</p>}

      {shown.length === 0 ? (
        <div className="orbit-empty">
          <strong>{rows.length === 0 ? 'No games yet' : 'Every game is hidden here'}</strong>
          <span>{rows.length === 0 ? 'Add a game and its saves show up on this page.' : 'They are still in the Library.'}</span>
          {rows.length > 0 && <button type="button" className="orbit-btn-solid" onClick={() => setShowHidden(true)}>Show them</button>}
        </div>
      ) : (
        <ul ref={list} className="orbit-rows is-saves">
          <li className="is-head" aria-hidden>
            <span />
            <small>Game</small>
            <small>Newest copy</small>
            <small className="is-number">Copies</small>
            <small>After each session</small>
            <span />
          </li>
          {shown.map((game) => {
            const copies = saves.copies[game.id] ?? [];
            const newest = datedCopies(copies)[0]?.when;
            return (
              <li
                key={game.id}
                {...bind(game.id)}
                data-orbit-save={game.id}
                className={cn(dragging === game.id && 'is-dragging', hiddenIds.includes(game.id) && 'is-off')}
                onContextMenu={(event) => openMenu(event, game.id)}
              >
                <GripVertical className="orbit-rows-grip" aria-hidden />
                <div className="orbit-rows-main">
                  <Cover game={game} className="orbit-table-cover" />
                  <div>
                    <button type="button" className="orbit-table-link" onClick={() => setDetailId(game.id)}>{game.title}</button>
                    <small title={saves.dirs[game.id]}>{folderLine(game.id)}</small>
                  </div>
                </div>
                <span className="orbit-rows-when">{newest ?? 'None yet'}</span>
                <span className="is-number">{copies.length}</span>
                <Switch label={`Back up ${game.title} after each session`} checked={auto.includes(game.id)} onChange={(on) => toggle('auto', game.id, on)} />
                <button type="button" className="orbit-iconbtn" aria-label={`More for ${game.title}`} title="More" aria-haspopup="menu" onClick={(event) => openMenu(event, game.id)}><Ellipsis /></button>
              </li>
            );
          })}
        </ul>
      )}
      {!native && <p className="orbit-setnote mt-4">Backups run in the desktop app.</p>}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuGame ? gameItems(menuGame) : pageItems()} onClose={() => setMenu(null)} />}
      {detail && <SaveDialog game={detail} saves={saves} onRestore={() => setRestoring({ games: [detail], cloud: null })} onClose={() => setDetailId(null)} />}
      {restoring && askText && (
        <ConfirmDialog
          title={askText.title}
          description={askText.description}
          confirmLabel="Restore"
          onCancel={() => setRestoring(null)}
          onConfirm={() => {
            const { cloud, games: chosen } = restoring;
            setRestoring(null);
            if (cloud) void saves.restoreCloud(cloud, chosen);
            else void saves.restore(chosen[0]);
          }}
        />
      )}
    </div>
  );
}
