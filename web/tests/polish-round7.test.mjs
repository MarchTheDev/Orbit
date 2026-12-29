import { appText, cssText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const settings = componentText('settings');
const tv = componentText('tv');
const css = cssText();
const edit = read('../src/components/detail/GameEditTab.tsx');
const picker = read('../src/components/detail/ArtworkPicker.tsx');
const launch = read('../src/components/detail/LaunchEditor.tsx');
const cover = read('../src/components/ui/Cover.tsx');
const app = appText();
const native = read('../src-tauri/src/saves.rs');
const nativeLaunch = read('../src-tauri/src/launch.rs');
const nativeLib = read('../src-tauri/src/lib.rs');
const session = read('../src-tauri/src/session.rs');

console.log('polish round 7 checks');
check('Known artwork renders immediately while nearby covers are warmed',
  tv.includes('warmCover(game)') && cover.includes('setDisplaySrc(src)') && cover.includes("fetchPriority={loading === 'eager' ? 'high' : 'auto'}"));
check('Liquid Glass uses opaque app-colored panels across platforms',
  css.includes('html.orbit-glass :is(') && css.includes('background-color: var(--c-panel) !important') && css.includes('blur(28px) saturate(1.12)'));
check('Game settings opens in the middle, artwork first, with four pages and no numbered sections',
  ['Game', 'Launch', 'Wine', 'Saves'].every((page) => edit.includes(`label: '${page}'`)) &&
    edit.includes('role="tablist"') && edit.includes('className="orbit-gameart"') &&
    !edit.includes('orbit-edit-face') && css.includes('.orbit-settings-page') && css.includes('.orbit-panelbox'));
check('The covers dialog keeps a slot per shape on the left and the found pictures for that slot on the right',
  edit.includes('<ArtworkSearch') && edit.includes('onPickSlot={') &&
    picker.includes('orbit-covers-slots') && picker.includes('orbit-covers-slot') && picker.includes('Load more') &&
    picker.includes('All') && css.includes('.orbit-covers-tile.is-wide') && css.includes('.orbit-covers-slot-frame.is-portrait'));
check('Saves opens its folder and removes the redundant status line and help paragraph',
  edit.includes('Open the folder') && edit.includes('revealInExplorer(savePath)') && !edit.includes('Saved folder:') && !edit.includes('Orbit searches this game’s common folders'));
check('The Saves tab automatically searches and exposes the existing PCGamingWiki path suggestions',
  edit.includes('findSave(game.title, saveHintsOf(game))') && edit.includes('suggestSaves(game.title)') && app.includes('onSaveDir={(path)'));
check('Launch companions include programs, shell scripts, browser pages, and separate arguments',
  launch.includes('Program') && launch.includes('Web page') && launch.includes("['sh', 'exe', 'AppImage']") && launch.includes('Arguments') && nativeLaunch.includes('command_for_path(path)') && session.includes('companion.url'));
check('Tools are one ReShade switch: on, off, or your own DLL, with nothing to configure first',
  edit.includes('Use ReShade with this game') && edit.includes('setReshade(game.id, next)') && edit.includes('Use a DLL I already have') &&
    !edit.includes('Graphics API') && !edit.includes('Adopt existing') &&
    nativeLib.includes('fn reshade_state(') && nativeLib.includes('fn reshade_set(') && nativeLib.includes('fn reshade_use_file('));
check('Save discovery tries editionless and Roman-numeral title variants like GhostHunterPro',
  native.includes('definitive edition') && native.includes('Part I') && native.includes('save_search_tries_editionless_and_roman_numeral_title_variants'));
(globalThis).__orbitFailures = ((globalThis.__orbitFailures ?? 0) + failures);
