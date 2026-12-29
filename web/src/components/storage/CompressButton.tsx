import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { compress, useCompression } from '../../services/compression';

/** Compress one game, or put it back. Says how far along it is while it runs. */
export function CompressButton({ game, smallest = false }: { game: Game; smallest?: boolean }) {
  const { packed, running, waiting } = useCompression();
  if (running?.gameId === game.id) {
    return <button type="button" className="orbit-btn-plain" disabled>{Math.floor(running.progress * 100)}%</button>;
  }
  if (waiting.some((job) => job.gameId === game.id)) {
    return <button type="button" className="orbit-btn-plain" disabled>Waiting</button>;
  }
  if (!packed[game.id]) {
    return <button type="button" className="orbit-btn-plain" onClick={() => compress([game], { smallest })}>Compress</button>;
  }
  return (
    <>
      <button type="button" className="orbit-iconbtn" title="Compress again, after an update" aria-label={`Compress ${game.title} again`} onClick={() => compress([game], { smallest })}>
        <RefreshCw />
      </button>
      <button type="button" className="orbit-btn-plain" title="Put the files back to full size" onClick={() => compress([game], { undo: true })}>Undo</button>
    </>
  );
}
