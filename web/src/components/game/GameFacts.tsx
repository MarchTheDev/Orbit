import type { Game, GameStatus } from '../../types';
import { STATUS_OPTIONS } from '../../data/status';
import { driveLabel } from '../../utils/drive';
import { fmtBytes, fmtDate, fmtMinutes } from '../../utils/format';
import { storyProgress } from '../../utils/libraryQuery';
import { OrbitRing } from '../ui/OrbitRing';
import { Select } from '../ui/Select';

/** The few numbers worth reading before anything else on the page. */
export function GameFacts({ game, liveSecs, onStatus }: { game: Game; liveSecs: number; onStatus: (status: GameStatus) => void }) {
  const played = game.playSecs + liveSecs;
  const progress = storyProgress({ ...game, playSecs: played });
  const percent = progress === null ? null : Math.round(progress * 100);
  return (
    <dl className="orbit-facts">
      <div className="orbit-facts-time">
        {percent !== null && <OrbitRing progress={progress ?? 0} label={`${percent}% of the main story`} />}
        <div>
          <dt>Playtime</dt>
          <dd>{fmtMinutes(played / 60)}</dd>
          <small>{percent !== null ? `${percent}% of a ${game.hltb?.main}h main story` : game.sessionCount > 0 ? `${game.sessionCount} ${game.sessionCount === 1 ? 'session' : 'sessions'}` : 'No sessions yet'}</small>
        </div>
      </div>
      <div>
        <dt>Last played</dt>
        <dd>{game.lastPlayed ? fmtDate(game.lastPlayed) : 'Never'}</dd>
      </div>
      <div>
        <dt>Status</dt>
        <dd>
          <Select value={game.status} onChange={onStatus} options={STATUS_OPTIONS} className="orbit-facts-select" menuClassName="w-44" ariaLabel="Status" />
        </dd>
      </div>
      {typeof game.meta?.rating === 'number' && (
        <div>
          <dt>Store score</dt>
          <dd>{game.meta.rating}<small className="inline"> / 100</small></dd>
        </div>
      )}
      {game.sizeBytes > 0 && (
        <div>
          <dt>Size</dt>
          <dd>{fmtBytes(game.sizeBytes)}</dd>
          {game.drive && <small>on {driveLabel(game.drive)}</small>}
        </div>
      )}
    </dl>
  );
}
