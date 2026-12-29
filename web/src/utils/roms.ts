import { EMULATORS, RETROARCH, ROM_SYSTEMS, systemById, type RomSystem } from '../data/romSystems';
import type { Game } from '../types';
import { hashHue } from './format';

/** A folder to look in. `system` is set when the player said what is in it. */
export interface RomFolder {
  path: string;
  system: string | null;
}
export interface Rom {
  path: string;
  system: string;
  bytes: number;
}
export interface Emulator {
  program: string;
  args: string;
}
export interface RomLibrary {
  folders: RomFolder[];
  emulators: Record<string, Emulator>;
  files: Rom[];
}
/** What a scan found, before anything is known about it. */
export interface RomFile {
  path: string;
  bytes: number;
}

const parts = (path: string) => path.split(/[\\/]/).filter(Boolean);
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const endingOf = (path: string) => /\.([^.\\/]+)$/.exec(path)?.[1].toLowerCase() ?? '';
const slashed = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const holds = (folder: string, path: string) => slashed(path).startsWith(`${slashed(folder)}/`);
const plays = (system: RomSystem, ending: string) => system.own.includes(ending) || system.shared.includes(ending);

export const ROM_ENDINGS = [...new Set(ROM_SYSTEMS.flatMap((system) => [...system.own, ...system.shared]))];

/**
 * Which system a file is for, or null when nothing says.
 *
 * The player's own answer for the folder comes first, then an ending only one
 * system uses, then the nearest folder named after a system.
 */
export function systemOf(path: string, folders: readonly RomFolder[] = []): string | null {
  const ending = endingOf(path);
  const said = folders
    .filter((folder) => folder.system && holds(folder.path, path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const chosen = systemById(said?.system);
  if (chosen) return plays(chosen, ending) ? chosen.id : null;
  const sure = ROM_SYSTEMS.find((system) => system.own.includes(ending));
  if (sure) return sure.id;
  for (const folder of parts(path).slice(0, -1).reverse()) {
    const name = plain(folder);
    const named = ROM_SYSTEMS.find((system) => system.folders.includes(name) || plain(system.art) === name);
    if (named) return plays(named, ending) ? named.id : null;
  }
  return null;
}

export const romFileName = (path: string) => (parts(path).pop() ?? path).replace(/\.[^.]+$/, '');
const DISC = /\s*[([](?:disc|disk|cd)\s*(\d+)[^)\]]*[)\]]/i;

/** `Legend of Zelda, The - Link's Awakening (USA) [!]` as a person would say it. */
export function romTitle(path: string): string {
  const name = romFileName(path).replace(/_/g, ' ');
  const disc = DISC.exec(name)?.[1];
  const bare = name
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/^(.+?), (The|A|An|Le|La|Les|Die|Der|Das)\b/, '$2 $1')
    .replace(/\s+-\s+/g, ': ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${bare || name.trim()}${disc && Number(disc) > 1 ? `, disc ${disc}` : ''}`;
}

/**
 * The files worth a cover, each with its system.
 *
 * A disc image often comes as a sheet and its tracks, and a set of discs as a
 * playlist and the discs. Only the sheet or the playlist is the game.
 */
export function romsFrom(found: readonly RomFile[], folders: readonly RomFolder[]): { files: Rom[]; unknown: number } {
  const folderOf = (path: string) => slashed(path.slice(0, path.length - (parts(path).pop() ?? '').length));
  const sheets = new Set(found.filter(({ path }) => ['cue', 'gdi'].includes(endingOf(path))).map(({ path }) => folderOf(path)));
  const lists = new Set(found.filter(({ path }) => endingOf(path) === 'm3u').map(({ path }) => `${folderOf(path)}/${plain(romTitle(path))}`));
  const files: Rom[] = [];
  let unknown = 0;
  for (const { path, bytes } of found) {
    const ending = endingOf(path);
    if (['bin', 'img', 'iso'].includes(ending) && sheets.has(folderOf(path))) continue;
    const game = `${folderOf(path)}/${plain(romTitle(path.replace(DISC, '')))}`;
    if (ending !== 'm3u' && DISC.test(romFileName(path)) && lists.has(game)) continue;
    const system = systemOf(path, folders);
    if (system) files.push({ path, bytes, system });
    else unknown += 1;
  }
  return { files, unknown };
}

/** Its box, from the libretro collection, which files them by ROM name. */
export function romArt(rom: Pick<Rom, 'path' | 'system'>): string | null {
  const system = systemById(rom.system);
  if (!system) return null;
  // The collection writes `_` for the marks a file name cannot have.
  const name = romFileName(rom.path).replace(/[&*/:`<>?\\|"]/g, '_');
  return `https://thumbnails.libretro.com/${encodeURIComponent(system.art)}/Named_Boxarts/${encodeURIComponent(name)}.png`;
}

const idFor = (path: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) hash = Math.imul(hash ^ path.charCodeAt(i), 0x01000193);
  return `rom-${(hash >>> 0).toString(36)}-${path.length.toString(36)}`;
};

/** The library game a ROM is, or becomes the first time it is played. */
export function romGame(rom: Rom, showArt: boolean): Game {
  const title = romTitle(rom.path);
  return {
    id: idFor(rom.path),
    title,
    inLibrary: true,
    launch: { kind: 'rom', system: rom.system, path: rom.path },
    exePath: null,
    installDir: null,
    drive: '',
    sizeBytes: 0,
    sizeGb: 0,
    status: 'backlog',
    favorite: false,
    manualPlaySecs: 0,
    playSecs: 0,
    lastPlayed: null,
    addedAt: new Date().toISOString(),
    notes: '',
    coverPath: null,
    meta: { summary: '', genres: [], developer: '', releaseYear: null, rating: null, coverUrl: showArt ? romArt(rom) : null, source: 'none' },
    companions: [],
    hue: hashHue(title),
    sessionCount: 0,
    longestSecs: 0,
    running: false,
  };
}

export interface EmulatorChoice extends Emulator {
  name: string;
}
export interface InstalledEmulators {
  programs: Record<string, string>;
  cores: string[];
}

/** Every program name to look for on this machine. */
export function emulatorNames(os: 'windows' | 'linux'): string[] {
  return [...new Set([...Object.values(EMULATORS), RETROARCH].flatMap((emulator) => emulator[os]))];
}

/** The installed emulators that can play a system, best first. */
export function emulatorChoices(system: RomSystem, installed: InstalledEmulators, os: 'windows' | 'linux'): EmulatorChoice[] {
  const where = (names: string[]) => names.map((name) => installed.programs[name]).find(Boolean);
  const own = system.emulators.flatMap((id) => {
    const program = where(EMULATORS[id][os]);
    return program ? [{ name: EMULATORS[id].name, program, args: EMULATORS[id].args }] : [];
  });
  const retroarch = where(RETROARCH[os]);
  const cores = retroarch
    ? system.cores.flatMap((core) => {
        const file = installed.cores.find((path) => romFileName(path).toLowerCase().startsWith(core));
        return file ? [{ name: `RetroArch, ${core.replace(/_/g, ' ')}`, program: retroarch, args: `-L "${file}" "{rom}"` }] : [];
      })
    : [];
  return [...own, ...cores];
}

/** What to call an emulator somebody chose, from its program. */
export function emulatorName(emulator: Emulator): string {
  const file = (parts(emulator.program).pop() ?? '').toLowerCase();
  const fits = (name: string) => (name.endsWith('*') ? file.startsWith(name.slice(0, -1)) : file === name);
  if ([...RETROARCH.windows, ...RETROARCH.linux].some(fits)) return 'RetroArch';
  const known = Object.values(EMULATORS).find(({ windows, linux }) => [...windows, ...linux].some(fits));
  return known?.name ?? romFileName(emulator.program);
}

/** Emulators whose arguments Orbit can fill in when their program is picked. */
export function defaultArgs(program: string): string {
  const name = emulatorName({ program, args: '' });
  return Object.values(EMULATORS).find((emulator) => emulator.name === name)?.args ?? '"{rom}"';
}

/** A system there are games for. */
export interface SystemShelf {
  system: RomSystem;
  count: number;
  ready: boolean;
}

/** The systems there are games for, the fullest first. */
export function romShelves({ files, emulators }: RomLibrary): SystemShelf[] {
  const counts = new Map<string, number>();
  for (const { system } of files) counts.set(system, (counts.get(system) ?? 0) + 1);
  return ROM_SYSTEMS
    .filter((system) => counts.has(system.id))
    .map((system) => ({ system, count: counts.get(system.id) ?? 0, ready: Boolean(emulators[system.id]) }))
    .sort((a, b) => b.count - a.count);
}
