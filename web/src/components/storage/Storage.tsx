import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { cachedSizes, listDrives, refreshSizes, type DriveInfo } from '../../services/native';
import { fmtBytes } from '../../utils/format';
import { driveUse } from '../../utils/driveUse';
import { HeadStat, PageHead } from '../ui/Page';
import { DriveStrip } from './DriveStrip';
import { LibraryFolders } from './LibraryFolders';
import { StoredGames } from './StoredGames';

/**
 * Where the installed games live.
 *
 * Opening the page never walks a disk. The sizes are the ones already known,
 * and "Measure again" is the only button here that reads the drives.
 */
export function Storage({
  games,
  folders,
  setFolders,
  onOpen,
  onMove,
  onImport,
}: {
  games: Game[];
  folders: string[];
  setFolders: (next: string[]) => void;
  onOpen: (gameId: string) => void;
  onMove: (gameId: string) => void;
  /** Looks through one folder for games that are not in the library yet. */
  onImport: (folder: string) => void;
}) {
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [measuring, setMeasuring] = useState(false);

  useEffect(() => {
    let alive = true;
    void Promise.all([listDrives(), cachedSizes()]).then(([found, known]) => {
      if (!alive) return;
      setDrives(found);
      setSizes(known);
    });
    return () => {
      alive = false;
    };
  }, []);

  const measure = useCallback(async () => {
    setMeasuring(true);
    try {
      setSizes(await refreshSizes(folders));
      setDrives(await listDrives());
    } finally {
      setMeasuring(false);
    }
  }, [folders]);

  const used = useMemo(() => driveUse(games, drives), [games, drives]);
  const total = used.reduce((sum, use) => sum + use.gameBytes, 0);

  return (
    <div className="orbit-page">
      <PageHead
        title="Storage"
        meta={
          <>
            <HeadStat value={fmtBytes(total)} label="of games" />
            <HeadStat value={games.length} label="installed" />
          </>
        }
      >
        <button type="button" className="orbit-btn-solid" onClick={() => void measure()} disabled={measuring}>
          <RefreshCw className={measuring ? 'animate-spin' : undefined} />
          {measuring ? 'Measuring' : 'Measure again'}
        </button>
      </PageHead>

      {games.length === 0 ? (
        <div className="orbit-empty">
          <strong>No installed games yet</strong>
          <span>Add a folder below, or bring games in from Launchers.</span>
        </div>
      ) : (
        <>
          {used.map((use) => <DriveStrip key={use.key} use={use} onOpen={onOpen} />)}
          <StoredGames drives={used} onOpen={onOpen} onMove={onMove} />
        </>
      )}
      <LibraryFolders games={games} folders={folders} sizes={sizes} onChange={setFolders} onScan={onImport} />
    </div>
  );
}
