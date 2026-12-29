import { PAD_BUTTONS } from './shortcuts';
import type { PadAction } from './gamepad';

/** What a button can be given. The d-pad and the left stick always move. */
export type PadCommand = Exclude<PadAction, 'up' | 'down' | 'left' | 'right'>;
/** What each button does, by its number. A button that is not there does nothing. */
export type PadMap = Partial<Record<number, PadCommand>>;
export type PadNames = 'xbox' | 'playstation' | 'nintendo';

export interface ControllerSettings {
  /** What is printed on the player's own controller. */
  names?: PadNames;
  /**
   * The buttons that were changed, by where they were: `everywhere`, `tv`, or
   * `game:` and the game's id. `none` is a button that was turned off.
   */
  maps?: Record<string, Record<string, PadCommand | 'none'>>;
}

export const EVERYWHERE = 'everywhere';
export const TV = 'tv';
export const gameScope = (id: string) => `game:${id}`;
export const scopeGame = (scope: string) => (scope.startsWith('game:') ? scope.slice(5) : null);

export const DEFAULT_PAD_MAP: PadMap = { 0: 'activate', 1: 'back', 2: 'search', 3: 'details', 4: 'page-left', 5: 'page-right', 9: 'play' };

export const PAD_COMMANDS: { command: PadCommand; label: string }[] = [
  { command: 'activate', label: 'Open or press' },
  { command: 'back', label: 'Go back' },
  { command: 'play', label: 'Play or stop' },
  { command: 'details', label: 'Show the game' },
  { command: 'favorite', label: 'Add to favorites' },
  { command: 'search', label: 'Search' },
  { command: 'page-left', label: 'Previous page' },
  { command: 'page-right', label: 'Next page' },
  { command: 'tv', label: 'TV mode' },
  { command: 'settings', label: 'Settings' },
];
export const commandLabel = (command: PadCommand | undefined) => PAD_COMMANDS.find((item) => item.command === command)?.label ?? 'Nothing';

/** The buttons a controller drawing shows, in reading order. */
export const PAD_KEYS = [6, 4, 7, 5, 8, 9, 3, 2, 1, 0, 10, 11];

const PRINTED: Record<PadNames, Record<number, string>> = {
  xbox: { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'View', 9: 'Menu', 10: 'LS', 11: 'RS' },
  playstation: { 0: '✕', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Create', 9: 'Options', 10: 'L3', 11: 'R3' },
  nintendo: { 0: 'B', 1: 'A', 2: 'Y', 3: 'X', 4: 'L', 5: 'R', 6: 'ZL', 7: 'ZR', 8: '−', 9: '+', 10: 'LS', 11: 'RS' },
};
const SPOKEN: Record<string, string> = { '✕': 'Cross', '○': 'Circle', '□': 'Square', '△': 'Triangle', '−': 'Minus', '+': 'Plus', LS: 'Left stick press', RS: 'Right stick press' };

export const buttonPrint = (index: number, names: PadNames = 'xbox') => PRINTED[names][index] ?? PAD_BUTTONS.find((button) => button.index === index)?.label ?? `${index}`;
export const buttonTitle = (index: number, names: PadNames = 'xbox') => {
  const print = buttonPrint(index, names);
  return SPOKEN[print] ?? print;
};

/** The buttons as they work with these in force, each on top of the last. */
export function padMapFor(settings: ControllerSettings | undefined, scopes: readonly string[]): PadMap {
  const map: PadMap = { ...DEFAULT_PAD_MAP };
  for (const scope of [EVERYWHERE, ...scopes]) {
    for (const [button, command] of Object.entries(settings?.maps?.[scope] ?? {})) {
      if (command === 'none') delete map[Number(button)];
      else if (PAD_COMMANDS.some((item) => item.command === command)) map[Number(button)] = command;
    }
  }
  return map;
}

export const buttonFor = (command: PadCommand, map: PadMap): number | null => {
  const found = PAD_KEYS.filter((index) => map[index] === command).sort((a, b) => a - b)[0];
  return found ?? null;
};

/** What a scope starts from: Everywhere, or the way Orbit comes. */
export const baseOf = (settings: ControllerSettings | undefined, scope: string): PadMap =>
  (scope === EVERYWHERE ? DEFAULT_PAD_MAP : padMapFor(settings, []));

/**
 * Give a button another job, or null when that would leave no way to press
 * something or to go back, which a controller could not undo.
 */
export function assignButton(settings: ControllerSettings | undefined, scope: string, index: number, command: PadCommand | null): ControllerSettings | null {
  const changed = { ...settings?.maps?.[scope] };
  if ((baseOf(settings, scope)[index] ?? null) === command) delete changed[index];
  else changed[index] = command ?? 'none';
  const next: ControllerSettings = { ...settings, maps: { ...settings?.maps, [scope]: changed } };
  const works = Object.keys(next.maps ?? {}).every((name) => {
    const jobs = Object.values(padMapFor(next, [name]));
    // A game's own buttons can be in force on top of the TV's.
    const inTv = Object.values(padMapFor(next, name === TV ? [TV] : [TV, name]));
    return [jobs, inTv].every((list) => list.includes('activate') && list.includes('back'));
  });
  return works ? next : null;
}

/** Forget what was changed in one place. */
export function resetScope(settings: ControllerSettings | undefined, scope: string): ControllerSettings {
  const { [scope]: _, ...maps } = settings?.maps ?? {};
  return { ...settings, maps };
}
