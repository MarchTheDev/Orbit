import { FolderOpen, Images, Play, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { overlayDelete, overlayGallery, revealInExplorer, type GalleryItem } from '../../services/native';
import type { Game } from '../../types';
import { fileSize, takenAt } from '../../utils/captures';
import { say } from '../../utils/toast';
import { CAPTURE_KINDS, CAPTURE_LABELS, captureCounts, captureFolderName, CaptureThumb, isCaptureKind, type CaptureKind } from '../Captures';
import { CaptureViewerModal } from '../ui/CaptureViewerModal';
import { Checkbox } from '../ui/Checkbox';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { PageHead } from '../ui/Page';
import { Popover } from '../ui/Popover';
import { Select } from '../ui/Select';

/** Pictures drawn at a time. A long history is thousands of them. */
const STEP = 60;
const CAPTIONS = [['when', 'When it was taken'], ['size', 'File size'], ['file', 'File name']] as const;

/** Every screenshot, recording and replay, newest first. */
export function Album({ games }: { games: Game[] }) {
  const [captures, setCaptures] = useState<GalleryItem[] | null>(null);
  const [kind, setKind] = useState<CaptureKind | 'all'>('all');
  /** One game's captures, by the folder they are kept in. */
  const [folder, setFolder] = useState('');
  const [captions, setCaptions] = useState({ when: true, size: false, file: false });
  const [limit, setLimit] = useState(STEP);
  const [viewing, setViewing] = useState<GalleryItem | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; item: GalleryItem } | null>(null);
  const [deleting, setDeleting] = useState<GalleryItem | null>(null);

  const load = useCallback(() => {
    void overlayGallery().catch(() => []).then((rows) => setCaptures(rows.filter((item) => isCaptureKind(item.kind))));
  }, []);
  // Read again when the window comes back from a game that was filming.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const byFolder = useMemo(() => new Map(games.map((game) => [captureFolderName(game.title), game])), [games]);
  const titleOf = (item: GalleryItem) => byFolder.get(item.game)?.title ?? item.game;
  const counts = captureCounts(captures ?? []);
  const folders = useMemo(() => {
    const found = new Map<string, number>();
    for (const { game } of captures ?? []) found.set(game, (found.get(game) ?? 0) + 1);
    return [...found].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [captures]);
  const shown = useMemo(
    () => (captures ?? []).filter((item) => (kind === 'all' || item.kind === kind) && (!folder || item.game === folder)),
    [captures, kind, folder],
  );
  const filter = (change: () => void) => {
    change();
    setLimit(STEP);
  };

  const remove = (item: GalleryItem) => {
    setDeleting(null);
    if (viewing?.path === item.path) setViewing(null);
    void overlayDelete(item.path).then(load).catch((reason) => say(String(reason).replace(/^Error:\s*/, ''), 'error'));
  };
  const menuItems = (item: GalleryItem): MenuItem[] => [
    { label: item.kind === 'screenshot' ? 'Open the picture' : 'Play the clip', icon: item.kind === 'screenshot' ? Images : Play, onSelect: () => setViewing(item) },
    { label: 'Show in its folder', icon: FolderOpen, onSelect: () => void revealInExplorer(item.path) },
    { kind: 'sep' },
    { label: 'Delete capture…', icon: Trash2, danger: true, onSelect: () => setDeleting(item) },
  ];

  return (
    <div className="orbit-page">
      <PageHead title="Album" meta={<span>Screenshots and clips from every game</span>}>
        {captures?.[0] && (
          <button type="button" className="orbit-btn-solid" onClick={() => void revealInExplorer(shown[0]?.path ?? captures[0].path)}>
            <FolderOpen className="size-4" strokeWidth={1.5} />
            Open folder
          </button>
        )}
      </PageHead>

      {captures && captures.length > 0 && (
        <div className="orbit-toolrow">
          <div className="orbit-segmented" role="group" aria-label="Which kind">
            <button type="button" aria-pressed={kind === 'all'} onClick={() => filter(() => setKind('all'))}>Everything</button>
            {CAPTURE_KINDS.filter((id) => counts[id] > 0).map((id) => (
              <button key={id} type="button" aria-pressed={kind === id} onClick={() => filter(() => setKind(id))}>{CAPTURE_LABELS[id].many} {counts[id]}</button>
            ))}
          </div>
          <Select
            value={folder}
            onChange={(next) => filter(() => setFolder(next))}
            className="!w-60"
            ariaLabel="Which game"
            options={[{ value: '', label: 'Every game' }, ...folders.map(([id, count]) => ({ value: id, label: `${byFolder.get(id)?.title ?? id} (${count})` }))]}
          />
          <Popover label="Captions" align="start" button={<><SlidersHorizontal className="size-4" strokeWidth={1.5} />Captions</>}>
            {CAPTIONS.map(([id, label]) => (
              <Checkbox key={id} checked={captions[id]} onChange={(on) => setCaptions((current) => ({ ...current, [id]: on }))} label={label} />
            ))}
          </Popover>
        </div>
      )}

      {captures?.length === 0 && (
        <div className="orbit-empty">
          <strong>No captures yet</strong>
          <span>Screenshots, recordings and replays you take with the overlay are kept here.</span>
        </div>
      )}
      {captures && captures.length > 0 && shown.length === 0 && <div className="orbit-empty"><strong>Nothing of that kind yet</strong></div>}

      <ul className="orbit-shots">
        {shown.slice(0, limit).map((item) => (
          <li key={item.path}>
            <button
              type="button"
              data-orbit-pad="tile"
              onClick={() => setViewing(item)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setMenu({ x: event.clientX, y: event.clientY, item });
              }}
            >
              <span className="orbit-shot-art"><CaptureThumb item={item} /></span>
              <strong>{titleOf(item)}</strong>
              <small>{[CAPTURE_LABELS[item.kind as CaptureKind].one, captions.when && takenAt(item), captions.size && fileSize(item)].filter(Boolean).join(', ')}</small>
              {captions.file && <small>{item.name}</small>}
            </button>
          </li>
        ))}
      </ul>
      {shown.length > limit && <button type="button" className="orbit-btn-solid mt-8" onClick={() => setLimit(limit + STEP)}>Show more</button>}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.item)} onClose={() => setMenu(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete this capture?"
          description={`${deleting.name} is removed from the disk. This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        />
      )}
      <CaptureViewerModal
        item={viewing}
        items={shown}
        resolveGame={(item) => ({ game: byFolder.get(item.game), title: titleOf(item) })}
        onSelect={setViewing}
        onClose={() => setViewing(null)}
        onDelete={setDeleting}
      />
    </div>
  );
}
