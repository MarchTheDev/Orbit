import { componentText } from './source.mjs';
import { readFileSync } from 'node:fs';

let failures = 0;
function check(name, ok) {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}`); }
}
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const palette = read('../src/components/CommandPalette.tsx');
const drag = read('../src/hooks/useDragReorder.ts');
const library = componentText('library', 'game');
const backlog = componentText('backlog', 'releases');
const art = read('../src/utils/art.ts');
const cover = read('../src/components/ui/Cover.tsx');
const hltbRust = read('../src-tauri/src/hltb.rs');
const hltbPage = componentText('plan');
const nonSteam = read('../src/services/nonSteam.ts');

console.log('polish round 4 checks');
check('Command Palette preview hides the Installed badge',
  palette.includes("launcherLabel(game) !== 'Installed'"));
check('Command Palette arrow keys stop bubbling and visual grouping preserves row order',
  palette.includes("e.key === 'ArrowDown'") && palette.includes('e.stopPropagation()') && palette.includes('if (last?.group === row.group)'));
check('Focused-game quick actions no longer get injected ahead of Recent',
  !palette.includes('Focused library game quick context actions'));
check('Palette pins persist, render a Pinned group, and entries expose a right-click context menu',
  palette.includes("orbit.palette.pinned") && palette.includes("group: 'Pinned'") && palette.includes('onContextMenu') && palette.includes('Remove from Recent'));
check('Drag uses the dragged card live center against the original geometric slots and still keeps cardAt fallback',
  drag.includes('const cx = draggedSlot.left + draggedSlot.width / 2 + rawDX') && drag.includes('matchedSlotIdx === origIdx') && drag.includes('cardAt(cards, x, y, heldId)') && drag.includes("e.preventDefault();"));
check('Drag no longer adds a square box-shadow overlay', !drag.includes('slotEl.style.boxShadow'));
check('covers and rows can both be dragged while the library is in its own order',
  (library.match(/useDragReorder\(selecting \? undefined : onReorder/g) ?? []).length === 2);
check('High-resolution Steam hero and portrait fallbacks are ordered ahead of low-resolution artwork',
  art.includes('library_hero_2x.jpg') && art.includes('library_hero.jpg') && art.includes('library_600x900_2x.jpg') && art.includes('decodeArtwork') && art.includes('prewarmLibraryArtwork'));
check('Cover memoizes aspect ratio and retries the available high-resolution source chain',
  cover.includes('aspectRatios') && cover.includes('coverArtCandidates(game)'));
check('HLTB parsing returns regional releases and catalogue metadata; non-Steam page displays it and queries Wikidata',
  ['release_world', 'release_na', 'release_eu', 'release_jp', 'profile_dev', 'profile_pub', 'profile_genre'].every((field) => hltbRust.includes(field)) && hltbPage.includes('details?.releaseRegions') && hltbPage.includes('details?.publishers') && nonSteam.includes('wikidata.org/w/api.php'));

(globalThis).__orbitFailures = ((globalThis).__orbitFailures ?? 0) + failures;
