/** ROMs: which system a file is for, what it is called, and what opens it. */
import { ROM_SYSTEMS, EMULATORS } from '../src/data/romSystems.ts';
import { defaultArgs, emulatorChoices, emulatorName, romArt, romGame, romShelves, romTitle, romsFrom, systemOf } from '../src/utils/roms.ts';
import { startOf } from '../src/utils/libraryQuery.ts';
import { needsMetadata } from '../src/utils/metadataMerge.ts';
import { checker } from './dom.mjs';

const { check, done } = checker();
const files = (...paths) => paths.map((path) => ({ path, bytes: 1 }));
const system = (id) => ROM_SYSTEMS.find((item) => item.id === id);

check('every emulator a system names is known', ROM_SYSTEMS.every((item) => item.emulators.every((id) => EMULATORS[id])));
const own = ROM_SYSTEMS.flatMap((item) => item.own);
check('an ending that settles the system belongs to one system', new Set(own).size === own.length
  && !ROM_SYSTEMS.some((item) => item.shared.some((ending) => own.includes(ending))));
const names = ROM_SYSTEMS.flatMap((item) => item.folders);
check('a folder name means one system', new Set(names).size === names.length);

check('a clear ending is enough', systemOf('/stuff/a.gba') === 'gba');
check('a shared ending needs its folder', systemOf('/roms/PS2/a.iso') === 'ps2' && systemOf('D:\\Roms\\PSP\\USA\\a.iso') === 'psp');
check('nothing is guessed', systemOf('/downloads/ubuntu.iso') === null && systemOf('/roms/GBA/a.iso') === null);
check('the player knows better', systemOf('/x/games/a.zip', [{ path: '/x/games', system: 'snes' }]) === 'snes');
check('one folder does not speak for its neighbour', systemOf('/x/games2/a.zip', [{ path: '/x/games', system: 'snes' }]) === null);

check('titles lose their tags', romTitle('/r/Legend of Zelda, The - Link\'s Awakening (USA) [!].gb') === 'The Legend of Zelda: Link\'s Awakening');
check('a second disc says so', romTitle('/r/Game (USA) (Disc 2).chd') === 'Game, disc 2' && romTitle('/r/Game (Disc 1).chd') === 'Game');

const psx = romsFrom(files('/r/psx/A/A.cue', '/r/psx/A/A (Track 1).bin', '/r/psx/B.bin', '/r/psx/C.m3u', '/r/psx/C (Disc 1).chd', '/r/psx/C (Disc 2).chd', '/r/psx/D (Disc 1).chd', '/r/x.zip'), []);
check('tracks and listed discs are not games of their own',
  psx.files.map((rom) => romTitle(rom.path)).join() === 'A,B,C,D', psx.files.map((rom) => rom.path).join());
check('files nothing is known about are counted', psx.unknown === 1);

const rom = { path: '/r/snes/Zelda & Friends? (USA).sfc', system: 'snes', bytes: 1 };
check('box art is asked for by file name', decodeURIComponent(romArt(rom)).endsWith('Super Nintendo Entertainment System/Named_Boxarts/Zelda _ Friends_ (USA).png'));
const game = romGame(rom, true);
check('a ROM keeps its game', game.id === romGame(rom, false).id && game.id !== romGame({ ...rom, path: `${rom.path}2` }, true).id);
check('it is a library game that starts as a ROM', game.inLibrary && startOf(game) === 'rom' && game.launch.system === 'snes');
check('no store is asked about it', !needsMetadata(game));
check('art can be turned off', romGame(rom, false).meta.coverUrl === null);

const found = { programs: { 'dolphin-emu': '/usr/bin/dolphin-emu', retroarch: '/usr/bin/retroarch' }, cores: ['/c/dolphin_libretro.so', '/c/snes9x_libretro.so'] };
check('an emulator of its own comes before RetroArch', emulatorChoices(system('gamecube'), found, 'linux').map((choice) => choice.name).join('|') === 'Dolphin|RetroArch, dolphin');
check('RetroArch is given the core', emulatorChoices(system('snes'), found, 'linux')[0].args === '-L "/c/snes9x_libretro.so" "{rom}"');
check('RetroArch without a core is not offered', emulatorChoices(system('gba'), found, 'linux').length === 0);
check('a program somebody picked is recognised', emulatorName({ program: 'C:\\E\\duckstation-qt-x64-ReleaseLTCG.exe', args: '' }) === 'DuckStation' && defaultArgs('/a/pcsx2-qt') === '-batch "{rom}"');
check('an unknown one still gets the file', defaultArgs('/a/mine') === '"{rom}"');

const shelves = romShelves({ folders: [], emulators: { snes: { program: '/x', args: '' } }, files: [rom, ...psx.files] });
check('the fullest shelf comes first', shelves.map(({ system: { id }, ready }) => `${id}:${ready}`).join() === 'ps1:false,snes:true');
done();
