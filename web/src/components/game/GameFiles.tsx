import { systemById } from '../../data/romSystems';
import { FolderOpen } from 'lucide-react';
import { PROTON_TIERS } from '../../data/protonTiers';
import type { Game } from '../../types';
import { canCompress, useCompression } from '../../services/compression';
import { openExternal } from '../../services/desktop';
import { revealInExplorer } from '../../services/native';
import { driveLabel } from '../../utils/drive';
import { fmtBytes, fmtDate } from '../../utils/format';
import { START_LABELS, startOf } from '../../utils/libraryQuery';
import { desktopOs } from '../../utils/platform';
import { reportLine, reportOf } from '../../utils/protonDb';
import { storeAppId } from '../../utils/steam';
import { CompressButton } from '../storage/CompressButton';

/** Where the game is on this PC, how it starts, and where to read more. */
export function GameFiles({ game, onEdit, onFindOnSteam, ownButtons, onButtons }: { game: Game; onEdit: () => void; ownButtons: boolean; onButtons: () => void; onFindOnSteam: () => void }) {
  const appId = storeAppId(game);
  const folder = game.installDir;
  const packed = useCompression().packed[game.id];
  const linux = desktopOs() === 'linux';
  const report = linux ? reportOf(game) : null;
  return (
    <>
      <div className="orbit-section-head">
        <h2>Files and launch</h2>
        <button type="button" className="orbit-btn-plain" onClick={onEdit}>Change how it starts</button>
      </div>
      <dl className="orbit-rows">
        <div><dt>Starts from</dt><dd>{START_LABELS[startOf(game)]}</dd></div>
        {game.launch.kind === 'rom' && <div><dt>{systemById(game.launch.system)?.name ?? 'Console'} file</dt><dd>{game.launch.path}</dd></div>}
        {folder && (
          <div>
            <dt>Folder</dt>
            <dd>
              <button type="button" className="orbit-path" onClick={() => void revealInExplorer(folder)} title="Show in the file manager">
                <span>{folder}</span> <FolderOpen className="size-4 shrink-0" strokeWidth={1.5} />
              </button>
            </dd>
          </div>
        )}
        {game.sizeBytes > 0 && <div><dt>Size</dt><dd>{fmtBytes(game.sizeBytes)}{game.drive && ` on ${driveLabel(game.drive)}`}</dd></div>}
        {report && <div><dt>On Linux</dt><dd><strong>{PROTON_TIERS[report.tier].label}</strong> <span className="orbit-dim">{reportLine(report)}</span></dd></div>}
        {folder && canCompress() && (
          <div>
            <dt>Compression</dt>
            <dd className="orbit-row-action">
              <span>{packed ? `Saves ${fmtBytes(packed.fullBytes - packed.diskBytes)}` : 'Full size'}</span>
              <CompressButton game={game} />
            </dd>
          </div>
        )}
        <div>
          <dt>Controller</dt>
          <dd className="orbit-row-action">
            <span>{ownButtons ? 'Its own buttons in Orbit' : 'The same buttons as everywhere'}</span>
            <button type="button" className="orbit-btn-plain" onClick={onButtons}>{ownButtons ? 'Change' : 'Give it its own'}</button>
          </dd>
        </div>
        <div><dt>Added</dt><dd>{fmtDate(game.addedAt)}</dd></div>
      </dl>
      <div className="orbit-links">
        {appId !== null
          ? <button type="button" onClick={() => void openExternal(`https://steamdb.info/app/${appId}/`)}>SteamDB</button>
          : game.launch.kind !== 'rom' && <button type="button" onClick={onFindOnSteam}>Find on Steam</button>}
        {linux && appId !== null && <button type="button" onClick={() => void openExternal(`https://www.protondb.com/app/${appId}`)}>ProtonDB</button>}
        <button type="button" onClick={() => void openExternal(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}`)}>PCGamingWiki</button>
      </div>
    </>
  );
}
