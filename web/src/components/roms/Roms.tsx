import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ROM_SYSTEMS } from '../../data/romSystems';
import { scanRomFolders, useRoms } from '../../services/romLibrary';
import type { Game } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { emulatorName, romGame, romShelves, romTitle, type Rom, type RomFolder } from '../../utils/roms';
import { announce, say } from '../../utils/toast';
import { GameTile } from '../ui/GameTile';
import { PageHead } from '../ui/Page';
import { SearchField } from '../ui/SearchField';
import { EmulatorDialog } from './EmulatorDialog';
import { RomFolders } from './RomFolders';
import { SystemCards } from './SystemCards';

/** Covers drawn at once. A collection can hold thousands. */
const SHOWN = 120;
/** “The Legend of Zelda” is looked for under L. */
const sortTitle = (title: string) => title.replace(/^(The|A|An) /, '');
const games = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'game' : 'games'}`;

/** Games for older consoles, by system, started with the player's own emulators. */
export function Roms({
  library,
  chosen,
  onChoose,
  showArt,
  onPlay,
  onOpen,
}: {
  /** Orbit's own games, among them the ROMs that have been played. */
  library: Game[];
  chosen: string | null;
  onChoose: (system: string) => void;
  /** Whether boxes may be fetched from libretro. */
  showArt: boolean;
  onPlay: (game: Game) => void;
  onOpen: (id: string) => void;
}) {
  const roms = useRoms();
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(SHOWN);
  const [scanning, setScanning] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const shelves = useMemo(() => romShelves(roms), [roms]);
  const shelf = shelves.find(({ system }) => system.id === chosen) ?? shelves[0];
  const played = useMemo(
    () => new Map(library.flatMap((game) => (game.launch.kind === 'rom' ? [[game.launch.path, game] as const] : []))),
    [library],
  );
  const listed = useMemo(() => {
    const wanted = text.trim().toLowerCase();
    return roms.files
      .filter((rom) => (wanted ? true : rom.system === shelf?.system.id))
      .map((rom) => ({ rom, title: romTitle(rom.path) }))
      .filter(({ title }) => title.toLowerCase().includes(wanted))
      .sort((a, b) => sortTitle(a.title).localeCompare(sortTitle(b.title)));
  }, [roms.files, shelf?.system.id, text]);

  const scan = async (folders?: RomFolder[]) => {
    setScanning(true);
    try {
      const { added, gone, unknown, missing } = await scanRomFolders(folders);
      announce({
        text: added === 0 && gone === 0 ? 'Nothing new in your ROM folders' : [added > 0 && `${games(added)} found`, gone > 0 && `${games(gone)} no longer there`].filter(Boolean).join(', '),
        detail: missing.length > 0
          ? `${missing.join(', ')} could not be read. Is the drive plugged in?`
          : unknown > 0 ? `${unknown} more could be for several systems. Say what each folder holds and they show up too.` : undefined,
      });
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setScanning(false);
    }
  };

  const gameFor = (rom: Rom) => played.get(rom.path) ?? romGame(rom, showArt);
  const press = (rom: Rom) => {
    if (!roms.emulators[rom.system]) {
      onChoose(rom.system);
      setText('');
      setChoosing(true);
      return;
    }
    onPlay(gameFor(rom));
  };

  return (
    <div className="orbit-page">
      <PageHead title="ROMs" meta={roms.files.length > 0 ? `${games(roms.files.length)} on ${shelves.length} ${shelves.length === 1 ? 'system' : 'systems'}` : 'Games for older consoles, started with the emulators you already use'}>
        {roms.folders.length > 0 && (
          <button type="button" className="orbit-btn-solid" disabled={scanning} onClick={() => void scan()}>
            <RefreshCw className={scanning ? 'animate-spin' : undefined} /> {scanning ? 'Looking' : 'Scan folders'}
          </button>
        )}
      </PageHead>

      {shelf ? (
        <>
          <SystemCards
            shelves={shelves}
            chosen={text ? '' : shelf.system.id}
            onChoose={(id) => {
              onChoose(id);
              setText('');
              setLimit(SHOWN);
            }}
          />
          <section className="orbit-section">
            <div className="orbit-section-head">
              <div>
                <h2>{text ? `Titles with “${text.trim()}”` : shelf.system.name}</h2>
                {!text && <p className="orbit-quiet">{roms.emulators[shelf.system.id] ? `Opens with ${emulatorName(roms.emulators[shelf.system.id])}` : 'Choose the emulator you use and these games start with it.'}</p>}
              </div>
              <div className="orbit-rom-tools">
                <SearchField value={text} onChange={setText} placeholder="Search all ROMs" />
                <button type="button" className={shelf.ready ? 'orbit-btn-plain' : 'orbit-btn-solid'} onClick={() => setChoosing(true)}>
                  {shelf.ready ? 'Change emulator' : 'Choose an emulator'}
                </button>
              </div>
            </div>
            {listed.length === 0 && <p className="orbit-quiet">No ROM has that in its title.</p>}
            <div className="orbit-romgrid">
              {listed.slice(0, limit).map(({ rom }) => {
                const game = gameFor(rom);
                const known = played.get(rom.path);
                return (
                  <div key={rom.path}>
                    <GameTile
                      game={game}
                      line={known?.playSecs ? `${fmtMinutes(known.playSecs / 60)} played` : text ? ROM_SYSTEMS.find((system) => system.id === rom.system)?.name : undefined}
                      onOpen={() => press(rom)}
                    />
                    {known && <button type="button" className="orbit-rom-open" data-orbit-pad-skip="" onClick={() => onOpen(known.id)}>Open its page</button>}
                  </div>
                );
              })}
            </div>
            {listed.length > limit && <button type="button" className="orbit-btn-plain mt-4" onClick={() => setLimit(limit + SHOWN)}>Show more, {(listed.length - limit).toLocaleString()} left</button>}
          </section>
        </>
      ) : (
        <div className="orbit-empty">
          <strong>No ROMs yet</strong>
          <span>Add the folder you keep them in. A folder for each system, such as “SNES” or “PS2”, helps Orbit tell them apart.</span>
        </div>
      )}
      <RomFolders folders={roms.folders} busy={scanning} onScan={(folders) => void scan(folders)} />
      {choosing && shelf && <EmulatorDialog key={shelf.system.id} system={shelf.system} current={roms.emulators[shelf.system.id]} onClose={() => setChoosing(false)} />}
    </div>
  );
}
