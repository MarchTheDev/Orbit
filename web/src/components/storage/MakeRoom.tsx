import type { Game } from '../../types';
import { compress, stopCompression, useCompression } from '../../services/compression';
import { fmtBytes } from '../../utils/format';
import { Segmented } from '../ui/Popover';

const METHODS = [{ value: 'balanced', label: 'Balanced' }, { value: 'smallest', label: 'Smallest' }] as const;
export type Method = (typeof METHODS)[number]['value'];
const SEVERAL = 8;

/** Packing the biggest games, all at once or one by one in the list below it. */
export function MakeRoom({ games, method, onMethod }: { games: Game[]; method: Method; onMethod: (method: Method) => void }) {
  const { packed, running, waiting } = useCompression();
  const saved = Object.values(packed).reduce((sum, { fullBytes, diskBytes }) => sum + fullBytes - diskBytes, 0);
  const next = games.filter((game) => game.installDir && game.sizeBytes > 0 && !packed[game.id]).slice(0, SEVERAL);

  return (
    <section className="orbit-drive">
      <div className="orbit-section-head">
        <div>
          <h2 className="orbit-title-2">Make room</h2>
          <p className="orbit-quiet">
            Windows can keep a game compressed and it plays as before. {saved > 0 ? `${fmtBytes(saved)} saved so far.` : 'You can undo it at any time.'}
          </p>
        </div>
        {!running && next.length > 0 && (
          <button type="button" className="orbit-btn-solid" onClick={() => compress(next, { smallest: method === 'smallest' })}>
            {next.length === 1 ? 'Compress the biggest game' : `Compress the ${next.length} biggest`}
          </button>
        )}
      </div>
      {running ? (
        <div className="orbit-packing" role="status">
          <span>{running.undo ? 'Putting back' : 'Compressing'} {running.title}{waiting.length > 0 && `, ${waiting.length} waiting`}</span>
          <b>{Math.floor(running.progress * 100)}%</b>
          <button type="button" className="orbit-btn-plain" onClick={stopCompression}>Stop</button>
          <i style={{ width: `${running.progress * 100}%` }} />
        </div>
      ) : (
        <div className="orbit-packing-method">
          <Segmented label="How hard to compress" value={method} options={METHODS} onChange={onMethod} />
          <p className="orbit-quiet">{method === 'balanced' ? 'Quick to load. Right for games you play.' : 'Takes longer and saves more. Right for games you rarely open.'}</p>
        </div>
      )}
    </section>
  );
}
