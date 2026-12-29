import type { Game } from '../../types';
import { fmtBytes } from '../../utils/format';
import { driveBlocks, type DriveUse } from '../../utils/driveUse';
import { Cover } from '../ui/Cover';

/** A drive drawn to scale: a block for each game, then other files, then the room left. */
export function DriveStrip({ use, onOpen }: { use: DriveUse; onOpen: (id: string) => void }) {
  const { shown, restCount, restBytes } = driveBlocks(use);
  const { info } = use;
  const total = info?.total ?? use.gameBytes;
  const name = info?.label ? `${info.label} (${use.key})` : use.key || 'Drive not known';
  const share = (bytes: number) => ({ flex: `${Math.max(bytes / (total || 1), 0.0001)} 0 0` });
  const caption = (game: Game) => `${game.title}, ${fmtBytes(game.sizeBytes)}`;

  return (
    <section className="orbit-drive">
      <div className="orbit-section-head">
        <h2 className="orbit-title-2">{name}</h2>
        <span className="orbit-quiet">
          {info ? `${fmtBytes(info.free)} free of ${fmtBytes(info.total)}` : `${fmtBytes(use.gameBytes)} of games`}
        </span>
      </div>
      {total > 0 && (
        <div className="orbit-drive-strip">
          {shown.map((game) => (
            <button
              key={game.id}
              type="button"
              style={share(game.sizeBytes)}
              title={caption(game)}
              aria-label={`Open ${caption(game)}`}
              onClick={() => onOpen(game.id)}
            >
              <Cover game={game} className="orbit-drive-art" />
              {game.sizeBytes / total > 0.09 && <strong>{game.title}</strong>}
            </button>
          ))}
          {restBytes > 0 && (
            <span className="is-rest" style={share(restBytes)} title={`${restCount} smaller games, ${fmtBytes(restBytes)}`} />
          )}
          {use.otherBytes > 0 && (
            <span className="is-other" style={share(use.otherBytes)} title={`Other files, ${fmtBytes(use.otherBytes)}`}>
              {use.otherBytes / total > 0.09 && 'Other files'}
            </span>
          )}
          {info && <span style={share(info.free)} title={`${fmtBytes(info.free)} free`} />}
        </div>
      )}
    </section>
  );
}
