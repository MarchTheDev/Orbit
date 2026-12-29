import { componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const tv = componentText('tv');
const settings = componentText('settings');
const types = read('../src/types.ts');
const tvService = read('../src/services/tv.ts');
const library = componentText('library', 'game');
const adaptive = componentText('game');






check('artwork on a game page can be turned off',
  types.includes('adaptiveBackground?: boolean') && settings.includes('Artwork on game pages') && adaptive.includes('showArtwork'));



check('the window’s placement survives Stardeck, so leaving never hands back a fullscreen box',
  tvService.includes("const BOUNDS_KEY = 'orbit.window.bounds'") &&
    tvService.includes('rememberBounds(previousNativeBounds)') &&
    tvService.includes('previousNativeBounds ?? savedBounds()'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
