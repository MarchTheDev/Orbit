import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Images, Play, Trash2 } from 'lucide-react';
import type { Game } from '../../types';
import { overlayDelete, overlayGallery, revealInExplorer, type GalleryItem } from '../../services/native';
import { fmtMinutes } from '../../utils/format';
import { cn } from '../../utils/cn';
import { Cover } from '../ui/Cover';
import { CaptureViewerModal } from '../ui/CaptureViewerModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { PageHead } from '../ui/Page';
import { CAPTURE_KINDS, CAPTURE_LABELS, CaptureThumb, captureCounts, captureFolderName, isCaptureKind, type CaptureKind } from '../Captures';

/** A capture's file size, from what the gallery reported. */
function sizeOf(item: GalleryItem): string {
  const bytes = item.bytes ?? 0;
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dayKeyOf(item: GalleryItem): string {
  if (!item.at) return 'undated';
  const date = new Date(item.at * 1000);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabelOf(item: GalleryItem): string {
  if (!item.at) return 'Date unknown';
  const date = new Date(item.at * 1000);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const sameDay = (left: Date, right: Date) => left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
  if (sameDay(date, now)) return 'Today';
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

function whenOf(item: GalleryItem): string {
  if (!item.at) return '';
  const then = new Date(item.at * 1000);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = then.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay(then, now)) return `Today, ${time}`;
  if (sameDay(then, yesterday)) return `Yesterday, ${time}`;
  const sameYear = then.getFullYear() === now.getFullYear();
  return `${then.toLocaleDateString([], { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })}, ${time}`;
}
/** Every screenshot, recording and replay, grouped by the game it came from. */
export function AlbumView({ games }: { games: Game[] }) {
  const [captures, setCaptures] = useState<GalleryItem[] | null>(null);
  const [albumKind, setAlbumKind] = useState<CaptureKind | 'all'>('all');
  /** One game's captures, by capture folder, or every game's. */
  const [albumGame, setAlbumGame] = useState<string | 'all'>('all');
  const [viewerItem, setViewerItem] = useState<GalleryItem | null>(null);
  const [captureMenu, setCaptureMenu] = useState<{ x: number; y: number; item: GalleryItem } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GalleryItem | null>(null);
  /** Which facts are written under each picture. */
  const [under, setUnder] = useState({ name: true, date: true, size: true });
  const [underOpen, setUnderOpen] = useState(false);
  const underBox = useRef<HTMLDivElement>(null);
  // A menu that was opened and then left behind is a menu over the next page.
  useEffect(() => {
    if (!underOpen) return;
    const away = (event: MouseEvent) => {
      if (!underBox.current?.contains(event.target as Node)) setUnderOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUnderOpen(false);
    };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', key);
    };
  }, [underOpen]);  /** Bumped after a capture is removed, so the Album reads the disk again. */
  const [captureTick, setCaptureTick] = useState(0);
  const refreshCaptures = () => setCaptureTick((tick) => tick + 1);
  // Captures are read on opening, and again when the window comes back
  // from a game that was filming.
  useEffect(() => {
    let alive = true;
    const load = () => {
      void overlayGallery()
        .then((rows) => {
          if (alive) setCaptures(rows.filter((item) => isCaptureKind(item.kind)));
        })
        .catch(() => {
          if (alive) setCaptures([]);
        });
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, [captureTick]);

  const byFolder = useMemo(() => {
    const map = new Map<string, Game>();
    for (const game of games) map.set(captureFolderName(game.title), game);
    return map;
  }, [games]);

  const albumCounts = captureCounts(captures ?? []);
  // Items arrive newest first, so a game appears in the order it was last
  // played back to.
  const albumGroups = useMemo(() => {
    const map = new Map<string, { title: string; game?: Game; items: GalleryItem[] }>();
    for (const item of captures ?? []) {
      if (albumKind !== 'all' && item.kind !== albumKind) continue;
      if (albumGame !== 'all' && item.game !== albumGame) continue;
      const known = map.get(item.game) ?? {
        title: byFolder.get(item.game)?.title ?? item.game,
        game: byFolder.get(item.game),
        items: [],
      };
      known.items.push(item);
      map.set(item.game, known);
    }
    return [...map.values()];
  }, [captures, albumKind, albumGame, byFolder]);

  /**
   * The games that actually have captures, for the filter row.
   *
   * Built from the captures rather than from the library: a game with nothing
   * in the Album is not a way to filter the Album, and a capture whose game is
   * no longer in the library still needs a name to be found under.
   */
  const albumGames = useMemo(() => {
    const counts = new Map<string, { folder: string; title: string; game?: Game; count: number }>();
    for (const item of captures ?? []) {
      const known = counts.get(item.game) ?? {
        folder: item.game,
        title: byFolder.get(item.game)?.title ?? item.game,
        game: byFolder.get(item.game),
        count: 0,
      };
      known.count += 1;
      counts.set(item.game, known);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  }, [captures, byFolder]);

  /**
   * What a right click on a capture offers.
   *
   * The same verbs the overlay's own gallery has, because it is the same file:
   * look at it, show it in its folder, or delete it. Deleting asks first - the
   * picture is the only copy.
   */
  const visibleCaptures = useMemo(
    () => albumGroups.flatMap((group) => group.items),
    [albumGroups],
  );

  const captureItems = (item: GalleryItem): MenuItem[] => [
    {
      label: item.kind === 'screenshot' ? 'Open the picture' : 'Play this clip',
      icon: item.kind === 'screenshot' ? Images : Play,
      onSelect: () => setViewerItem(item),
    },
    { label: 'Show in its folder', icon: FolderOpen, onSelect: () => void revealInExplorer(item.path) },
    { kind: 'sep' },
    { label: 'Delete capture', icon: Trash2, danger: true, onSelect: () => setDeleteTarget(item) },
  ];
  return (
    <div className="orbit-page">
      <PageHead title="Album" />
      <section className="orbit-stats-panel">
        <div className="orbit-stats-panel-head">
          <h2>Album</h2>
          <span>
            {captures === null
              ? 'Reading captures…'
              : `${(albumGame === 'all' ? captures.filter((item) => albumKind === 'all' || item.kind === albumKind) : captures.filter((item) => item.game === albumGame && (albumKind === 'all' || item.kind === albumKind))).length} ${albumKind === 'all' ? 'items' : CAPTURE_LABELS[albumKind].many.toLowerCase()} across ${albumGroups.length} ${albumGroups.length === 1 ? 'game' : 'games'}`}
          </span>
        </div>

        <div className="orbit-album-tools">
          <div className="orbit-album-filterrow">
          <div className="orbit-minichips">
            <button aria-pressed={albumKind === 'all'} onClick={() => setAlbumKind('all')}>
              Everything <span className="opacity-60">{captures?.length ?? 0}</span>
            </button>
            {CAPTURE_KINDS.map((kind) => (
              <button key={kind} aria-pressed={albumKind === kind} onClick={() => setAlbumKind(kind)}>
                {CAPTURE_LABELS[kind].many} <span className="opacity-60">{albumCounts[kind]}</span>
              </button>
            ))}
          </div>

          {/* What is written under each picture. A menu rather than four
              switches in the open: the answer is usually "leave it alone",
              and a row of controls over a wall of photographs is the thing
              it was asked not to be. */}
          <div className="orbit-album-under" ref={underBox}>
            <button
              type="button"
              className="orbit-btnquiet"
              aria-expanded={underOpen}
              aria-haspopup="dialog"
              onClick={() => setUnderOpen((open) => !open)}
            >
              Shown under
              <span className="orbit-album-undercount">
                {Object.values(under).filter(Boolean).length}
              </span>
            </button>
            {underOpen && (
              <div className="orbit-album-undermenu" role="dialog" aria-label="Shown under each capture">
                {([
                  ['name', 'File name', 'Screenshot 2026-11-13 21-04-11.png'],
                  ['date', 'When it was taken', 'Today, 21:04'],
                  ['size', 'File size', '2.4 MB'],
                ] as const).map(([key, label, sample]) => (
                  <label key={key} className="orbit-album-underrow">
                    <span className="min-w-0">
                      <b>{label}</b>
                      <em>{sample}</em>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={under[key]}
                      aria-label={label}
                      onClick={() => setUnder((current) => ({ ...current, [key]: !current[key] }))}
                      className="orbit-switch"
                      data-on={under[key] || undefined}
                    >
                      <i />
                    </button>
                  </label>
                ))}
              </div>
            )}
          </div>
          </div>

          {/* The games, as their own covers rather than a dropdown: the
              Album is pictures, so the filter for it is pictures too. */}
          {albumGames.length > 1 && (
            <div className="space-y-3">
              <div className="orbit-album-games" role="group" aria-label="Only one game">
                <button
                  type="button"
                  className={cn('orbit-album-gamechip', albumGame === 'all' && 'is-on')}
                  aria-pressed={albumGame === 'all'}
                  onClick={() => setAlbumGame('all')}
                >
                  <span className="orbit-album-gamechip-art is-all">
                    <span className="orbit-album-all-covers" aria-hidden="true">
                      {albumGames.slice(0, 4).map((entry) => entry.game && (
                        <Cover key={entry.folder} game={entry.game} className="orbit-album-all-cover" fit="cover" />
                      ))}
                    </span>
                    <Images className="orbit-album-all-icon size-4" />
                  </span>
                  <span className="orbit-album-gamechip-name">All games</span>
                </button>
                {albumGames.map((entry) => (
                  <button
                    key={entry.folder}
                    type="button"
                    className={cn('orbit-album-gamechip', albumGame === entry.folder && 'is-on')}
                    aria-pressed={albumGame === entry.folder}
                    onClick={() => setAlbumGame(albumGame === entry.folder ? 'all' : entry.folder)}
                    title={`${entry.title} · ${entry.count}`}
                  >
                    <span className="orbit-album-gamechip-art">
                      {entry.game ? (
                        <Cover game={entry.game} className="size-full" fit="cover" />
                      ) : (
                        <span className="grid size-full place-items-center text-fluid text-[11px] font-semibold text-muted">
                          {entry.title.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="orbit-album-gamechip-name">{entry.title}</span>
                    <span className="orbit-album-gamechip-count">{entry.count}</span>
                  </button>
                ))}
              </div>

            </div>
          )}
        </div>

        {captures === null ? null : captures.length === 0 ? (
          <div className="orbit-gallery-empty mt-4">
            No captures yet. Screenshots, recordings and replays taken with the overlay are kept here,
            grouped by the game they came from.
          </div>
        ) : albumGroups.length === 0 ? (
          <div className="orbit-gallery-empty mt-4">Nothing of that kind yet.</div>
        ) : (
          <div className="orbit-album">
            {albumGroups.map((group) => (
              <div key={group.title} className="orbit-album-group">
                {/* The group header is the game's own cover and name, so a
                    wall of captures is read down the pictures rather than
                    down a column of coloured squares. */}
                <div className="orbit-album-head">
                  <span className="orbit-album-headart">
                    {group.game ? (
                      <Cover game={group.game} className="size-full" fit="cover" />
                    ) : (
                      <span className="grid size-full place-items-center bg-panel2 text-[11px] font-semibold text-muted">
                        {group.title.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate">{group.title}</h3>
                    <p>
                      {group.items.length} {group.items.length === 1 ? 'capture' : 'captures'}
                      {group.game ? ` · ${fmtMinutes(group.game.playSecs / 60)} played` : ''}
                    </p>
                  </div>
                </div>
                <div className="orbit-gallery">
                  {group.items.map((item, itemIndex) => {
                    const dayKey = dayKeyOf(item);
                    const showDayLabel = itemIndex === 0 || dayKeyOf(group.items[itemIndex - 1]) !== dayKey;
                    const whenLabel = under.date ? whenOf(item) : '';
                    const sizeLabel = under.size ? sizeOf(item) : '';
                    const hasFacts = Boolean(whenLabel || sizeLabel);
                    const hasFooter = Boolean(under.name || hasFacts);
                    return (
                      <Fragment key={item.path}>
                      {showDayLabel && <p className="orbit-album-day-label">{dayLabelOf(item)}</p>}
                      <button
                        type="button"
                        onClick={() => setViewerItem(item)}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setCaptureMenu({ x: event.clientX, y: event.clientY, item });
                        }}
                        title={item.name}
                        className="orbit-album-tile"
                      >
                        <span className="orbit-album-tileart">
                          <CaptureThumb item={item} />
                          {item.kind !== 'screenshot' && (
                            <span className="orbit-album-tilebadge">
                              {item.kind === 'recording' ? 'REC' : 'REPLAY'}
                            </span>
                          )}
                        </span>
                        {hasFooter && (
                          <span className="orbit-album-tilefoot">
                            {under.name && <span className="orbit-album-tilename">{item.name}</span>}
                            {hasFacts && (
                              <span className="orbit-album-tilefacts">
                                {whenLabel && <span>{whenLabel}</span>}
                                {sizeLabel && <span>{sizeLabel}</span>}
                              </span>
                            )}
                          </span>
                        )}
                      </button>
                      </Fragment>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {captureMenu && (
        <ContextMenu
          x={captureMenu.x}
          y={captureMenu.y}
          items={captureItems(captureMenu.item)}
          onClose={() => setCaptureMenu(null)}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete this capture?"
          description={`${deleteTarget.name} is removed from the disk. This cannot be undone.`}
          confirmLabel="Delete"
          confirmIcon={Trash2}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const target = deleteTarget;
            setDeleteTarget(null);
            if (viewerItem?.path === target.path) setViewerItem(null);
            void overlayDelete(target.path)
              .then(refreshCaptures)
              .catch(() => undefined);
          }}
        />
      )}
      <CaptureViewerModal
        item={viewerItem}
        items={visibleCaptures}
        resolveGame={(item) => {
          const g = byFolder.get(item.game);
          return { game: g, title: g?.title ?? item.game };
        }}
        onSelect={setViewerItem}
        onClose={() => setViewerItem(null)}
        onDelete={setDeleteTarget}
      />
    </div>
  );
}
