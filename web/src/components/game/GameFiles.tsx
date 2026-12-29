import { FolderOpen } from 'lucide-react';
import type { Game } from '../../types';
import { openExternal } from '../../services/desktop';
import { revealInExplorer } from '../../services/native';
import { driveLabel } from '../../utils/drive';
import { fmtBytes, fmtDate } from '../../utils/format';
import { START_LABELS, startOf } from '../../utils/libraryQuery';
import { storeAppId } from '../../utils/steam';

/** Where the game is on this PC, how it starts, and where to read more. */
export function GameFiles({ game, onEdit, onFindOnSteam }: { game: Game; onEdit: () => void; onFindOnSteam: () => void }) {
  const appId = storeAppId(game);
  const folder = game.installDir;
  return (
    <>
      <div className="orbit-section-head">
        <h2>Files and launch</h2>
        <button type="button" className="orbit-btn-plain" onClick={onEdit}>Change how it starts</button>
      </div>
      <dl className="orbit-rows">
        <div><dt>Starts from</dt><dd>{START_LABELS[startOf(game)]}</dd></div>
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
        <div><dt>Added</dt><dd>{fmtDate(game.addedAt)}</dd></div>
      </dl>
      <div className="orbit-links">
        {appId !== null
          ? <button type="button" onClick={() => void openExternal(`https://steamdb.info/app/${appId}/`)}>SteamDB</button>
          : <button type="button" onClick={onFindOnSteam}>Find on Steam</button>}
        <button type="button" onClick={() => void openExternal(`https://www.pcgamingwiki.com/w/index.php?search=${encodeURIComponent(game.title)}`)}>PCGamingWiki</button>
      </div>
    </>
  );
}
