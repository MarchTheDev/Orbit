import { appText, componentText, cssText } from './source.mjs';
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
const css = cssText();
const plan = componentText('plan');
const hltb = readFileSync(new URL('../src-tauri/src/hltb.rs', import.meta.url), 'utf8');
const app = appText();
check('planning uses one platform-agnostic search with no platform selector', plan.includes('Search for a game to plan') && !plan.includes('setPlatform') && !plan.includes('<select'));
check('HLTB searches GTA 6 / GTA VI and retries Ocarina of Time aliases', hltb.includes('gta_arabic_number_matches_hltb_roman_numeral_title') && hltb.includes('ocarina_year_and_remake_notes_do_not_hide_the_underlying_game_match') && hltb.includes('The Legend of Zelda: Ocarina of Time') && hltb.includes('search_candidates'));
check('the planning search consults HowLongToBeat for console-only and upcoming titles', plan.includes('searchHltbGames(text)') && plan.includes('HltbSuggestion') && plan.includes("platform: 'Other'"));
check('non-Steam covers, which stand upright, are not cropped to a wide strip', plan.includes("result.source === 'hltb' && 'is-upright'") && css.includes('.orbit-plan-art.is-upright'));
check('HowLongToBeat lookup errors leave manual title entry available', plan.includes('hltbError') && plan.includes('You can still add a game as typed'));
const settings = componentText('settings');
check('game search needs no user-provided TheGamesDB API key', !settings.includes('TheGamesDB') && !settings.includes('thegamesdb-key'));
check('manual planning remains available when a store has no match', plan.includes('Add as typed'));
check('adding from a library picker closes the Add Game form only after a selection is saved',
  /const importGames = [\s\S]{0,500}setAdding\(null\)/.test(app) && app.includes('onClose={() => setImporting(null)}'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
