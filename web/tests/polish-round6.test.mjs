import { componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const art = read('../src/utils/art.ts');
const library = componentText('library', 'game');
const backlog = componentText('backlog', 'releases');
const settings = componentText('settings');
const tv = componentText('tv');
const tvService = read('../src/services/tv.ts');

console.log('polish round 6 checks');
const wideCandidates = art.slice(art.indexOf('export function wideArtCandidates'), art.indexOf('/** A known usable source'));
check('wide-art fallbacks never stretch a portrait cover',
  !wideCandidates.includes('coverUrl') && !wideCandidates.includes('coverPath'));
check('Backlog has no rank numbers on cards',
  !backlog.includes('orbit-num absolute left-1 top-1') && !backlog.includes('`#${index + 1}`'));
check('Fullscreen exit restores a maximized window only after fullscreen has ended',
  tvService.includes('previousNativeBounds') && tvService.includes('window.isMaximized()') && tvService.includes('await window.setFullscreen(false)') && tvService.includes('await window.isFullscreen()') && !tvService.includes('w?.setFullscreen(false)'));
check('A maximized window comes back to the desk area rather than through maximize again',
  // Asking a frameless window to maximize can place it over the whole screen,
  // taskbar and all; laying it out inside the monitor's work area cannot.
  tvService.includes('await window.maximize()') === false &&
    tvService.includes('await settleInside(window, bounds, area)') &&
    tvService.includes('await window.setSize(new PhysicalSize(want.width, want.height))'));
check('And it puts the window back inside the monitor work area, so the bottom edge stays above the taskbar',
  tvService.includes('workArea()') && tvService.includes('monitor.workArea') && tvService.includes('limit.y + limit.height') && tvService.includes('Math.min(target.height, limit.height)'));
check('The restore is measured and repeated, because the compositor re-applies the frame after one pair of calls',
  /for \(let attempt = 0; attempt < 6; attempt \+= 1\)/.test(tvService) &&
    tvService.includes('await window.isMaximized().catch(() => false)') &&
    tvService.includes('Math.abs(size.height - want.height) <= 2'));
(globalThis).__orbitFailures = ((globalThis.__orbitFailures ?? 0) + failures);
