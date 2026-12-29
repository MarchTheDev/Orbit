import { useMemo, useState } from 'react';
import { FolderOpen, MoveRight } from 'lucide-react';
import type { Game } from '../../types';
import type { DriveUse } from '../../utils/driveUse';
import { canCompress, useCompression } from '../../services/compression';
import { openGameFolder } from '../../services/native';
import { fmtBytes } from '../../utils/format';
import { say } from '../../utils/toast';
import { cn } from '../../utils/cn';
import { CompressButton } from './CompressButton';
import { MakeRoom, type Method } from './MakeRoom';
import { Cover } from '../ui/Cover';

const FIRST = 20;

/** Every installed game with its size and folder, biggest first. */
export function StoredGames({
  drives,
  onOpen,
  onMove,
}: {
  drives: DriveUse[];
  onOpen: (id: string) => void;
  onMove: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const [method, setMethod] = useState<Method>('balanced');
  const { packed } = useCompression();
  const compresses = canCompress();
  const rows = useMemo(
    () =>
      drives
        .flatMap((use) => use.games.map((game) => ({ game, drive: use.key })))
        .sort((a, b) => b.game.sizeBytes - a.game.sizeBytes || a.game.title.localeCompare(b.game.title)),
    [drives],
  );
  const shown = all ? rows : rows.slice(0, FIRST);

  const openFolder = (game: Game) => {
    if (!game.installDir) return;
    void openGameFolder(game.installDir).catch((error: unknown) =>
      say(error instanceof Error ? error.message : String(error), 'error'),
    );
  };

  return (
    <>
    {compresses && <MakeRoom games={rows.map(({ game }) => game)} method={method} onMethod={setMethod} />}
    <section className="orbit-drive">
      <div className="orbit-section-head">
        <h2 className="orbit-title-2">Biggest games</h2>
      </div>
      <table className="orbit-table is-full">
        <thead>
          <tr>
            <th aria-label="Cover" />
            <th>Game</th>
            <th className="is-wide">Drive</th>
            <th className="is-number">Size</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {shown.map(({ game, drive }) => (
            <tr key={game.id}>
              <td className="is-cover"><Cover game={game} className="orbit-table-cover" /></td>
              <td>
                <button type="button" className="orbit-table-link" onClick={() => onOpen(game.id)}>{game.title}</button>
                <small title={game.installDir ?? undefined}>{game.installDir ?? 'No folder recorded, so Orbit cannot move it'}</small>
              </td>
              <td className="is-wide">{drive || 'Not known'}</td>
              <td className="is-number">
                {packed[game.id]
                  ? <>{fmtBytes(packed[game.id].diskBytes)}<small>was {fmtBytes(packed[game.id].fullBytes)}</small></>
                  : game.sizeBytes > 0 ? fmtBytes(game.sizeBytes) : 'Not measured'}
              </td>
              <td className={cn('is-buttons', compresses && 'is-wider')}>
                {game.installDir && (
                  <>
                    {compresses && <CompressButton game={game} smallest={method === 'smallest'} />}
                    <button type="button" className="orbit-iconbtn" title="Open the folder" aria-label={`Open the folder of ${game.title}`} onClick={() => openFolder(game)}>
                      <FolderOpen />
                    </button>
                    <button type="button" className="orbit-btn-plain" onClick={() => onMove(game.id)}>
                      <MoveRight /> Move
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown.length && (
        <button type="button" className="orbit-btn-plain mt-4" onClick={() => setAll(true)}>Show all {rows.length} games</button>
      )}
    </section>
    </>
  );
}
