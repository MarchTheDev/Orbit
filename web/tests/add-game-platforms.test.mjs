import { appText } from './source.mjs';
import { readFileSync } from 'node:fs';
import { launcherOn } from '../src/data/launchers.ts';

let failures = 0;
function check(name, okay) {
  console.log(`  ${okay ? 'ok   ' : 'FAIL '}${name}`);
  if (!okay) failures += 1;
}

console.log('OS-specific Add Game library choices');
check('Windows excludes Linux-only Heroic and Lutris libraries', !launcherOn('Lutris', 'windows') && !launcherOn('Heroic Games Library', 'windows'));
check('Linux excludes Windows-only libraries', !launcherOn('Epic Games', 'linux') && !launcherOn('Xbox', 'linux') && !launcherOn('EA app', 'linux'));
check('Steam remains available on both desktops', launcherOn('Steam', 'windows') && launcherOn('Steam', 'linux'));
const addGame = readFileSync(new URL('../src/components/modals/AddGameModal.tsx', import.meta.url), 'utf8');
const plan = readFileSync(new URL('../src/components/detail/PlanDialog.tsx', import.meta.url), 'utf8');
const hltb = readFileSync(new URL('../src-tauri/src/hltb.rs', import.meta.url), 'utf8');
const app = appText();
check('the Add Game picker filters its launcher rows by the current desktop OS', addGame.includes('LAUNCHERS.filter((launcher) => launcherOn(launcher.id, desktopOs()))'));
check('drive scanning is a library card in the same picker rather than a separate header button', addGame.includes('Game libraries') && addGame.includes('Drive or folder') && addGame.includes('<HardDrive') && !addGame.includes('Scan a drive or folder</button>'));
check('planning uses one platform-agnostic search with no platform selector', plan.includes('Search all games') && !plan.includes('setPlatform') && !plan.includes('<select'));
check('HLTB searches GTA 6 / GTA VI and retries Ocarina of Time aliases', hltb.includes('gta_arabic_number_matches_hltb_roman_numeral_title') && hltb.includes('ocarina_year_and_remake_notes_do_not_hide_the_underlying_game_match') && hltb.includes('The Legend of Zelda: Ocarina of Time') && hltb.includes('search_candidates'));
check('the planning search consults HowLongToBeat for console-only and upcoming titles', plan.includes('searchHltbGames(text)') && plan.includes('HltbSuggestion') && plan.includes("platform: 'Other'"));
check('HowLongToBeat is primary, with its titles and covers blended ahead of Steam results', plan.includes('searchHltbGames(text)') && plan.includes('hltbRows') && plan.includes('displayResults.map') && plan.includes('HowLongToBeat ·') && plan.includes('coverUrl: result.suggestion.coverUrl') && plan.includes("a.source === 'hltb' ? -1 : 1"));
check('non-Steam catalogue covers keep their full artwork instead of being cropped', plan.includes("steam ? 'h-12 w-28' : 'h-14 w-10 bg-black/20 p-0.5'") && plan.includes("steam ? 'object-cover' : 'object-contain'"));
check('search spinner and keyboard hints reflect both blended result sources', plan.includes('(looking || hltbLooking)') && plan.includes('!looking && !hltbLooking && displayResults.length > 0') && plan.includes('adds the selected game to your Backlog'));
check('HowLongToBeat lookup errors leave manual title entry available', plan.includes('hltbError') && plan.includes('temporarily unavailable') && plan.includes('Plan “{typed}” without a catalogue match'));
const settings = readFileSync(new URL('../src/components/SettingsView.tsx', import.meta.url), 'utf8');
check('game search needs no user-provided TheGamesDB API key', !settings.includes('TheGamesDB') && !settings.includes('thegamesdb-key'));
check('manual planning remains available when a store has no match', plan.includes('without a catalogue match'));
check('adding from a library picker closes the Add Game form only after a selection is saved',
  /const importGames = [\s\S]{0,500}setAdding\(null\)/.test(app) && app.includes('onClose={() => setImporting(null)}'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
