import { Play, Square } from 'lucide-react';

/** The one filled button on a TV screen. */
export function TvPlay({ running, onPlay, onStop }: { running: boolean; onPlay: () => void; onStop: () => void }) {
  return (
    <button type="button" className={running ? 'is-stop' : 'is-play'} data-tv-start="" data-tv-play="" onClick={running ? onStop : onPlay}>
      {running
        ? <><Square size={18} fill="currentColor" strokeWidth={0} /> Stop</>
        : <><Play size={20} fill="currentColor" strokeWidth={0} /> Play</>}
    </button>
  );
}
