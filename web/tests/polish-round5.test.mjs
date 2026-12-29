import { componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const palette = read('../src/components/CommandPalette.tsx');
const backlog = componentText('backlog', 'releases');
const settings = componentText('settings');
const art = read('../src/utils/art.ts');
const edit = read('../src/components/detail/GameEditTab.tsx');
const library = read('../src/hooks/useLibrary.ts');

console.log('polish round 5 checks');
check('Command Palette right preview pane has a clickable favorite button',
  palette.includes('onToggleFavorite={onToggleFavorite}') && palette.includes('<Heart className="size-4"'));
check('Observatory game info no longer shows a Steam app ID',
  !componentText('library', 'game').includes('Steam app ${game.meta.steamAppId}'));
const merge = read('../src/utils/metadataMerge.ts');
check('Player-picked art is retained above generated artwork and auto metadata preserves custom sources',
  art.includes('coverUrlCustom') && art.includes('backgroundUrlCustom') && edit.includes('coverUrlCustom:') && library.includes('mergeMetadata') && merge.includes('coverUrlCustom') && merge.includes('backgroundUrlCustom'));
(globalThis).__orbitFailures = ((globalThis).__orbitFailures ?? 0) + failures;
