import { useEffect, useSyncExternalStore } from 'react';
import type { Emulator, RomFolder, RomLibrary } from '../utils/roms';
import { emulatorChoices, emulatorNames, romsFrom, ROM_ENDINGS, type InstalledEmulators } from '../utils/roms';
import { ROM_SYSTEMS } from '../data/romSystems';
import { desktopOs } from '../utils/platform';
import { say } from '../utils/toast';
import { findEmulators, loadRoms, saveRoms, scanRoms } from './native';

const EMPTY: RomLibrary = { folders: [], emulators: {}, files: [] };
const listeners = new Set<() => void>();
let library: RomLibrary = EMPTY;
let loading: Promise<void> | null = null;

function show(next: RomLibrary) {
  library = next;
  listeners.forEach((listener) => listener());
}

/** Read once. A library that cannot be read is an empty one, never an error. */
export function openRoms(): Promise<void> {
  loading ??= loadRoms()
    .then((saved) => show({ ...EMPTY, ...saved }))
    .catch(() => undefined);
  return loading;
}

export function useRoms(): RomLibrary {
  useEffect(() => void openRoms(), []);
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => library);
}

async function change(patch: Partial<RomLibrary>) {
  await openRoms();
  show({ ...library, ...patch });
  await saveRoms(library).catch((error) => say(`The ROM list could not be saved: ${String(error)}`, 'error'));
}

export const setEmulator = (system: string, emulator: Emulator) => change({ emulators: { ...library.emulators, [system]: emulator } });

const below = (folder: string, path: string) => path.replace(/\\/g, '/').startsWith(`${folder.replace(/\\/g, '/').replace(/\/+$/, '')}/`);

/** Forget a folder and what was found in it. The files stay where they are. */
export function removeRomFolder(path: string) {
  const folders = library.folders.filter((folder) => folder.path !== path);
  return change({ folders, files: library.files.filter((rom) => folders.some((folder) => below(folder.path, rom.path))) });
}

/** What a scan did, in one line. */
export interface ScanResult {
  added: number;
  gone: number;
  unknown: number;
  missing: string[];
}

/** Look through the folders again. Files on a drive that is unplugged are kept. */
export async function scanRomFolders(folders: RomFolder[] = library.folders): Promise<ScanResult> {
  await openRoms();
  const scan = await scanRoms(folders.map((folder) => folder.path), ROM_ENDINGS);
  const { files, unknown } = romsFrom(scan.files, folders);
  const kept = library.files.filter((rom) => scan.missing.some((folder) => below(folder, rom.path)));
  const before = new Set(library.files.map((rom) => rom.path));
  const next = [...files, ...kept];
  const after = new Set(next.map((rom) => rom.path));
  await change({ folders, files: next });
  await chooseEmulators();
  return {
    added: next.filter((rom) => !before.has(rom.path)).length,
    gone: [...before].filter((path) => !after.has(path)).length,
    unknown,
    missing: scan.missing,
  };
}

export const here = () => (desktopOs() === 'windows' ? 'windows' : 'linux');

/** The emulators on this machine, looked for once a visit. */
let installed: Promise<InstalledEmulators> | null = null;
export function installedEmulators(again = false): Promise<InstalledEmulators> {
  if (again || !installed) installed = findEmulators(emulatorNames(here())).catch(() => ({ programs: {}, cores: [] }));
  return installed;
}

/** Give each system that has games and no emulator the first one that fits. */
async function chooseEmulators() {
  const wanting = ROM_SYSTEMS.filter((system) => !library.emulators[system.id] && library.files.some((rom) => rom.system === system.id));
  if (wanting.length === 0) return;
  const found = await installedEmulators();
  const chosen = wanting.flatMap((system) => {
    const [first] = emulatorChoices(system, found, here());
    return first ? [[system.id, { program: first.program, args: first.args }] as const] : [];
  });
  if (chosen.length > 0) await change({ emulators: { ...library.emulators, ...Object.fromEntries(chosen) } });
}
