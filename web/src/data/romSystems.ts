/** How a system's card is drawn. */
export type RomDevice = 'handheld' | 'pad' | 'pad3' | 'disc' | 'cube' | 'cabinet';

export interface RomSystem {
  id: string;
  name: string;
  device: RomDevice;
  hue: number;
  /** Endings only this system uses, which is enough to know the system. */
  own: string[];
  /** Endings several systems share. The folder's name decides those. */
  shared: string[];
  /** What people call its folder, without spaces or marks. */
  folders: string[];
  /** Programs that play it, the best known first. See `EMULATORS`. */
  emulators: string[];
  /** RetroArch cores that play it, by the start of their file name. */
  cores: string[];
  /** Its name in the libretro box art collection. */
  art: string;
}

const ZIP = ['zip', '7z'];
const DISC = ['cue', 'chd', 'iso', 'm3u'];

export const ROM_SYSTEMS: RomSystem[] = [
  { id: 'nes', name: 'NES', device: 'pad', hue: 4, own: ['nes', 'unf', 'fds'], shared: ZIP, folders: ['nes', 'famicom', 'nintendoentertainmentsystem', 'fds'], emulators: ['mesen', 'fceux', 'ares'], cores: ['mesen', 'nestopia', 'fceumm'], art: 'Nintendo - Nintendo Entertainment System' },
  { id: 'snes', name: 'Super Nintendo', device: 'pad', hue: 262, own: ['sfc', 'smc'], shared: ZIP, folders: ['snes', 'sfc', 'superfamicom', 'supernintendo', 'supernes', 'supernintendoentertainmentsystem'], emulators: ['snes9x', 'bsnes', 'mesen', 'ares'], cores: ['snes9x', 'bsnes'], art: 'Nintendo - Super Nintendo Entertainment System' },
  { id: 'n64', name: 'Nintendo 64', device: 'pad3', hue: 24, own: ['n64', 'z64', 'v64'], shared: ZIP, folders: ['n64', 'nintendo64'], emulators: ['rmg', 'project64', 'mupen64plus', 'ares'], cores: ['mupen64plus_next', 'parallel_n64'], art: 'Nintendo - Nintendo 64' },
  { id: 'gamecube', name: 'GameCube', device: 'cube', hue: 248, own: ['gcm'], shared: ['iso', 'rvz', 'gcz', 'ciso', 'm3u'], folders: ['gc', 'gamecube', 'ngc', 'nintendogamecube'], emulators: ['dolphin'], cores: ['dolphin'], art: 'Nintendo - GameCube' },
  { id: 'wii', name: 'Wii', device: 'disc', hue: 196, own: ['wbfs', 'wad'], shared: ['iso', 'rvz', 'gcz'], folders: ['wii', 'nintendowii'], emulators: ['dolphin'], cores: ['dolphin'], art: 'Nintendo - Wii' },
  { id: 'wiiu', name: 'Wii U', device: 'disc', hue: 206, own: ['wua', 'wud', 'wux', 'rpx'], shared: [], folders: ['wiiu', 'nintendowiiu'], emulators: ['cemu'], cores: [], art: 'Nintendo - Wii U' },
  { id: 'gb', name: 'Game Boy', device: 'handheld', hue: 78, own: ['gb'], shared: ZIP, folders: ['gb', 'gameboy', 'nintendogameboy'], emulators: ['mgba', 'sameboy', 'mesen'], cores: ['gambatte', 'sameboy', 'mgba'], art: 'Nintendo - Game Boy' },
  { id: 'gbc', name: 'Game Boy Color', device: 'handheld', hue: 168, own: ['gbc'], shared: ZIP, folders: ['gbc', 'gameboycolor', 'nintendogameboycolor'], emulators: ['mgba', 'sameboy', 'mesen'], cores: ['gambatte', 'sameboy', 'mgba'], art: 'Nintendo - Game Boy Color' },
  { id: 'gba', name: 'Game Boy Advance', device: 'handheld', hue: 128, own: ['gba'], shared: ZIP, folders: ['gba', 'gameboyadvance', 'nintendogameboyadvance'], emulators: ['mgba', 'mesen', 'ares'], cores: ['mgba', 'vbam'], art: 'Nintendo - Game Boy Advance' },
  { id: 'nds', name: 'Nintendo DS', device: 'handheld', hue: 214, own: ['nds'], shared: ZIP, folders: ['nds', 'ds', 'nintendods'], emulators: ['melonds', 'desmume'], cores: ['melonds', 'desmume'], art: 'Nintendo - Nintendo DS' },
  { id: '3ds', name: 'Nintendo 3DS', device: 'handheld', hue: 350, own: ['3ds', 'cci', 'cxi', '3dsx'], shared: [], folders: ['3ds', 'n3ds', 'nintendo3ds'], emulators: ['azahar', 'lime3ds', 'citra'], cores: ['citra'], art: 'Nintendo - Nintendo 3DS' },
  { id: 'ps1', name: 'PlayStation', device: 'disc', hue: 220, own: [], shared: [...DISC, 'bin', 'img', 'pbp'], folders: ['ps1', 'psx', 'psone', 'playstation', 'playstation1', 'sonyplaystation'], emulators: ['duckstation', 'mednafen'], cores: ['swanstation', 'mednafen_psx', 'pcsx_rearmed'], art: 'Sony - PlayStation' },
  { id: 'ps2', name: 'PlayStation 2', device: 'disc', hue: 236, own: [], shared: ['iso', 'chd', 'cso', 'bin', 'm3u'], folders: ['ps2', 'playstation2', 'sonyplaystation2'], emulators: ['pcsx2'], cores: ['pcsx2'], art: 'Sony - PlayStation 2' },
  { id: 'psp', name: 'PSP', device: 'handheld', hue: 280, own: [], shared: ['iso', 'cso', 'chd', 'pbp'], folders: ['psp', 'playstationportable', 'sonyplaystationportable'], emulators: ['ppsspp'], cores: ['ppsspp'], art: 'Sony - PlayStation Portable' },
  { id: 'megadrive', name: 'Mega Drive', device: 'pad', hue: 212, own: ['md', 'gen', 'smd'], shared: [...ZIP, 'bin'], folders: ['megadrive', 'genesis', 'md', 'segagenesis', 'segamegadrive', 'segamegadrivegenesis'], emulators: ['blastem', 'ares'], cores: ['genesis_plus_gx', 'picodrive'], art: 'Sega - Mega Drive - Genesis' },
  { id: 'mastersystem', name: 'Master System', device: 'pad', hue: 356, own: ['sms'], shared: ZIP, folders: ['mastersystem', 'sms', 'segamastersystem'], emulators: ['mesen', 'ares'], cores: ['genesis_plus_gx', 'smsplus'], art: 'Sega - Master System - Mark III' },
  { id: 'gamegear', name: 'Game Gear', device: 'handheld', hue: 188, own: ['gg'], shared: ZIP, folders: ['gamegear', 'gg', 'segagamegear'], emulators: ['mesen', 'ares'], cores: ['genesis_plus_gx', 'smsplus'], art: 'Sega - Game Gear' },
  { id: 'saturn', name: 'Saturn', device: 'disc', hue: 266, own: [], shared: [...DISC, 'bin'], folders: ['saturn', 'segasaturn'], emulators: ['mednafen'], cores: ['mednafen_saturn', 'kronos', 'yabasanshiro'], art: 'Sega - Saturn' },
  { id: 'dreamcast', name: 'Dreamcast', device: 'disc', hue: 20, own: ['gdi', 'cdi'], shared: ['chd', 'cue', 'm3u'], folders: ['dreamcast', 'dc', 'segadreamcast'], emulators: ['flycast', 'redream'], cores: ['flycast'], art: 'Sega - Dreamcast' },
  { id: 'xbox', name: 'Xbox', device: 'disc', hue: 110, own: ['xiso'], shared: ['iso'], folders: ['xbox', 'microsoftxbox'], emulators: ['xemu'], cores: [], art: 'Microsoft - Xbox' },
  { id: 'pcengine', name: 'PC Engine', device: 'pad', hue: 32, own: ['pce', 'sgx'], shared: [...ZIP, 'cue', 'chd'], folders: ['pcengine', 'tg16', 'turbografx16', 'pce', 'necpcengine'], emulators: ['mesen', 'mednafen', 'ares'], cores: ['mednafen_pce', 'mednafen_supergrafx'], art: 'NEC - PC Engine - TurboGrafx 16' },
  { id: 'atari2600', name: 'Atari 2600', device: 'pad', hue: 14, own: ['a26'], shared: [...ZIP, 'bin'], folders: ['atari2600', '2600', 'a2600'], emulators: ['stella'], cores: ['stella'], art: 'Atari - 2600' },
  { id: 'lynx', name: 'Atari Lynx', device: 'handheld', hue: 44, own: ['lnx'], shared: ZIP, folders: ['lynx', 'atarilynx'], emulators: ['mednafen'], cores: ['handy', 'mednafen_lynx'], art: 'Atari - Lynx' },
  { id: 'arcade', name: 'Arcade', device: 'cabinet', hue: 320, own: [], shared: [...ZIP, 'chd'], folders: ['arcade', 'mame', 'fbneo', 'neogeo', 'cps1', 'cps2', 'cps3'], emulators: ['mame'], cores: ['fbneo', 'mame'], art: 'MAME' },
];

export interface EmulatorInfo {
  name: string;
  args: string;
  /** What its program is called. `*` stands for whatever follows. */
  windows: string[];
  linux: string[];
}

/** The emulators Orbit knows how to talk to. Any other can be picked by hand. */
export const EMULATORS: Record<string, EmulatorInfo> = {
  ares: { name: 'ares', args: '"{rom}"', windows: ['ares.exe'], linux: ['ares', 'dev.ares.ares', 'ares*'] },
  azahar: { name: 'Azahar', args: '"{rom}"', windows: ['azahar.exe'], linux: ['azahar', 'org.azahar_emu.azahar', 'azahar*'] },
  blastem: { name: 'BlastEm', args: '"{rom}"', windows: ['blastem.exe'], linux: ['blastem', 'com.retrodev.blastem'] },
  bsnes: { name: 'bsnes', args: '"{rom}"', windows: ['bsnes.exe'], linux: ['bsnes', 'dev.bsnes.bsnes'] },
  cemu: { name: 'Cemu', args: '-g "{rom}"', windows: ['cemu.exe'], linux: ['cemu', 'info.cemu.cemu', 'cemu*'] },
  citra: { name: 'Citra', args: '"{rom}"', windows: ['citra-qt.exe', 'citra.exe'], linux: ['citra-qt', 'org.citra_emu.citra', 'citra*'] },
  desmume: { name: 'DeSmuME', args: '"{rom}"', windows: ['desmume*'], linux: ['desmume', 'org.desmume.desmume'] },
  dolphin: { name: 'Dolphin', args: '-b -e "{rom}"', windows: ['dolphin.exe'], linux: ['dolphin-emu', 'org.dolphinemu.dolphin-emu', 'dolphin-emu*'] },
  duckstation: { name: 'DuckStation', args: '-batch "{rom}"', windows: ['duckstation*'], linux: ['duckstation-qt', 'org.duckstation.duckstation', 'duckstation*'] },
  fceux: { name: 'FCEUX', args: '"{rom}"', windows: ['fceux.exe', 'fceux64.exe'], linux: ['fceux', 'com.fceux.fceux'] },
  flycast: { name: 'Flycast', args: '"{rom}"', windows: ['flycast.exe'], linux: ['flycast', 'org.flycast.flycast', 'flycast*'] },
  lime3ds: { name: 'Lime3DS', args: '"{rom}"', windows: ['lime3ds-gui.exe', 'lime3ds.exe'], linux: ['lime3ds-gui', 'io.github.lime3ds.lime3ds', 'lime3ds*'] },
  mame: { name: 'MAME', args: '-rompath "{folder}" "{name}"', windows: ['mame.exe', 'mame64.exe'], linux: ['mame', 'org.mamedev.mame'] },
  mednafen: { name: 'Mednafen', args: '"{rom}"', windows: ['mednafen.exe'], linux: ['mednafen'] },
  melonds: { name: 'melonDS', args: '"{rom}"', windows: ['melonds.exe'], linux: ['melonds', 'net.kuribo64.melonds', 'melonds*'] },
  mesen: { name: 'Mesen', args: '"{rom}"', windows: ['mesen.exe'], linux: ['mesen', 'mesen*'] },
  mgba: { name: 'mGBA', args: '"{rom}"', windows: ['mgba.exe'], linux: ['mgba-qt', 'mgba', 'io.mgba.mgba', 'mgba*'] },
  mupen64plus: { name: 'Mupen64Plus', args: '"{rom}"', windows: ['mupen64plus-ui-console.exe'], linux: ['mupen64plus'] },
  pcsx2: { name: 'PCSX2', args: '-batch "{rom}"', windows: ['pcsx2-qt.exe', 'pcsx2*'], linux: ['pcsx2-qt', 'net.pcsx2.pcsx2', 'pcsx2*'] },
  ppsspp: { name: 'PPSSPP', args: '"{rom}"', windows: ['ppssppwindows64.exe', 'ppssppwindows.exe'], linux: ['ppssppqt', 'ppssppsdl', 'ppsspp', 'org.ppsspp.ppsspp', 'ppsspp*'] },
  project64: { name: 'Project64', args: '"{rom}"', windows: ['project64.exe'], linux: [] },
  redream: { name: 'redream', args: '"{rom}"', windows: ['redream.exe'], linux: ['redream'] },
  rmg: { name: "Rosalie's Mupen GUI", args: '"{rom}"', windows: ['rmg.exe'], linux: ['rmg', 'com.github.rosalie241.rmg', 'rmg*'] },
  sameboy: { name: 'SameBoy', args: '"{rom}"', windows: ['sameboy.exe'], linux: ['sameboy'] },
  snes9x: { name: 'Snes9x', args: '"{rom}"', windows: ['snes9x-x64.exe', 'snes9x.exe'], linux: ['snes9x-gtk', 'snes9x', 'com.snes9x.snes9x', 'snes9x*'] },
  stella: { name: 'Stella', args: '"{rom}"', windows: ['stella.exe'], linux: ['stella', 'io.github.stella_emu.stella'] },
  xemu: { name: 'xemu', args: '-dvd_path "{rom}"', windows: ['xemu.exe'], linux: ['xemu', 'app.xemu.xemu', 'xemu*'] },
};

export const RETROARCH = { windows: ['retroarch.exe'], linux: ['retroarch', 'org.libretro.retroarch', 'retroarch*'] };

export const systemById = (id: string | null | undefined): RomSystem | undefined => ROM_SYSTEMS.find((system) => system.id === id);
