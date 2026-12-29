import type { InstalledEmulators, RomLibrary } from '../utils/roms';

/** What the ROMs page shows when Orbit runs in a browser. */
const TITLES: Record<string, string[]> = {
  snes: ['Chrono Trigger (USA).sfc', 'EarthBound (USA).sfc', 'Legend of Zelda, The - A Link to the Past (USA).sfc', 'Secret of Mana (USA).sfc', 'Star Fox (USA).sfc', 'Super Mario World (USA).sfc', 'Super Metroid (Japan, USA) (En,Ja).sfc'],
  gba: ['Advance Wars (USA).gba', 'Astro Boy - Omega Factor (USA).gba', 'Castlevania - Aria of Sorrow (USA).gba', 'Golden Sun (USA, Europe).gba', 'Metroid Fusion (USA).gba', 'WarioWare, Inc. - Mega Microgame$! (USA).gba'],
  ps1: ['Castlevania - Symphony of the Night (USA).chd', 'Final Fantasy VII (USA).m3u', 'Metal Gear Solid (USA) (Disc 1).chd', 'Vagrant Story (USA).chd'],
  megadrive: ['Gunstar Heroes (USA).md', 'Sonic The Hedgehog 2 (World).md', 'Streets of Rage 2 (USA).md'],
  gamecube: ['Metroid Prime (USA).rvz', 'Pikmin 2 (USA).rvz'],
};
const FOLDERS: Record<string, string> = { snes: 'SNES', gba: 'GBA', ps1: 'PSX', megadrive: 'Mega Drive', gamecube: 'GameCube' };

export const SAMPLE_ROMS: RomLibrary = {
  folders: [{ path: 'E:\\ROMs', system: null }],
  emulators: {
    snes: { program: 'C:\\Emulators\\snes9x\\snes9x-x64.exe', args: '"{rom}"' },
    gba: { program: 'C:\\Emulators\\mGBA\\mGBA.exe', args: '"{rom}"' },
    ps1: { program: 'C:\\Emulators\\DuckStation\\duckstation-qt-x64-ReleaseLTCG.exe', args: '-batch "{rom}"' },
    megadrive: { program: 'C:\\Emulators\\ares\\ares.exe', args: '"{rom}"' },
  },
  files: Object.entries(TITLES).flatMap(([system, names]) =>
    names.map((name) => ({ path: `E:\\ROMs\\${FOLDERS[system]}\\${name}`, system, bytes: 4_000_000 }))),
};

export const SAMPLE_EMULATORS: InstalledEmulators = {
  programs: { 'dolphin.exe': 'C:\\Emulators\\Dolphin\\Dolphin.exe', 'dolphin-emu': '/usr/bin/dolphin-emu', 'retroarch.exe': 'C:\\RetroArch\\retroarch.exe', retroarch: '/usr/bin/retroarch' },
  cores: ['/usr/lib/libretro/dolphin_libretro.so', '/usr/lib/libretro/snes9x_libretro.so'],
};
