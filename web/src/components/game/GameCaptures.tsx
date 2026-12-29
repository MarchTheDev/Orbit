import { useEffect, useState } from 'react';
import type { Game } from '../../types';
import { overlayDelete, overlayGallery, type GalleryItem } from '../../services/native';
import { takenAt } from '../../utils/captures';
import { CAPTURE_KINDS, CAPTURE_LABELS, CaptureThumb, captureCounts, capturesOf, type CaptureKind } from '../Captures';
import { CaptureViewerModal } from '../ui/CaptureViewerModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

/** The screenshots, recordings and replays taken in this game. */
export function GameCaptures({ game }: { game: Game }) {
  const [captures, setCaptures] = useState<GalleryItem[] | null>(null);
  const [kind, setKind] = useState<CaptureKind | 'all'>('all');
  const [viewing, setViewing] = useState<GalleryItem | null>(null);
  const [deleting, setDeleting] = useState<GalleryItem | null>(null);
  const [version, setVersion] = useState(0);

  // Captures are filed while the game runs, so they are read again whenever
  // the window comes back from it.
  useEffect(() => {
    let alive = true;
    const load = () => {
      void overlayGallery()
        .catch(() => [])
        .then((rows) => {
          if (alive) setCaptures(capturesOf(rows, game.title));
        });
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, [game.title, version]);

  if (captures === null) return <p className="orbit-quiet">Reading captures…</p>;
  if (captures.length === 0) return <p className="orbit-quiet">No captures yet. Screenshots, recordings and replays taken in this game are kept here.</p>;

  const counts = captureCounts(captures);
  const shown = captures.filter((item) => kind === 'all' || item.kind === kind);
  return (
    <>
      <div className="orbit-segmented mb-4 w-fit">
        <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>All {captures.length}</button>
        {CAPTURE_KINDS.filter((item) => counts[item] > 0).map((item) => (
          <button key={item} type="button" aria-pressed={kind === item} onClick={() => setKind(item)}>
            {CAPTURE_LABELS[item].many} {counts[item]}
          </button>
        ))}
      </div>
      <ul className="orbit-shots">
        {shown.map((item) => (
          <li key={item.path}>
            <button type="button" onClick={() => setViewing(item)} title={item.name}>
              <span className="orbit-shot-art"><CaptureThumb item={item} /></span>
              <small>{takenAt(item)}</small>
            </button>
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmDialog
          title="Delete this capture?"
          description={`${deleting.name} is removed from the disk. This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            if (viewing?.path === target.path) setViewing(null);
            void overlayDelete(target.path).then(() => setVersion((current) => current + 1)).catch(() => undefined);
          }}
        />
      )}
      <CaptureViewerModal
        item={viewing}
        items={shown}
        resolveGame={() => ({ game, title: game.title })}
        onSelect={setViewing}
        onClose={() => setViewing(null)}
        onDelete={setDeleting}
      />
    </>
  );
}
