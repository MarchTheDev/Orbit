import type { Game, GameStatus } from '../../types';
import { STATUS_OPTIONS } from '../../data/status';
import { PROTON_TIERS } from '../../data/protonTiers';
import { desktopOs } from '../../utils/platform';
import { reportLine, reportOf } from '../../utils/protonDb';
import { fmtDate, fmtMinutes } from '../../utils/format';
import { Select } from '../ui/Select';

/** The few numbers worth reading before anything else on the page. */
export function GameFacts({ game, liveSecs, onStatus }: { game: Game; liveSecs: number; onStatus: (status: GameStatus) => void }) {
  const report = desktopOs() === 'linux' ? reportOf(game) : null;
  return (
    <dl className="orbit-facts">
      <div>
        <dt>Status</dt>
        <dd>
          <Select value={game.status} onChange={onStatus} options={STATUS_OPTIONS} className="orbit-facts-select" menuClassName="w-44" ariaLabel="Status" />
        </dd>
      </div>
      <div>
        <dt>Played</dt>
        <dd>{fmtMinutes((game.playSecs + liveSecs) / 60)}</dd>
      </div>
      <div>
        <dt>Sessions</dt>
        <dd>{game.sessionCount}</dd>
      </div>
      <div>
        <dt>Last played</dt>
        <dd>{game.lastPlayed ? fmtDate(game.lastPlayed) : 'Never'}</dd>
      </div>
      {typeof game.meta?.rating === 'number' && (
        <div>
          <dt>Critics</dt>
          <dd>{game.meta.rating}</dd>
        </div>
      )}
      {report && report.tier !== 'unknown' && (
        <div title={reportLine(report)}>
          <dt>On Linux</dt>
          <dd>{PROTON_TIERS[report.tier].label}</dd>
        </div>
      )}
    </dl>
  );
}
