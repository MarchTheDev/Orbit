import { appText, cssText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
let failures = 0;
const check = (label, ok) => { if (ok) console.log(`  ok   ${label}`); else { failures++; console.log(`  FAIL ${label}`); } };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = cssText();
const tv = read('../src/components/TvMode.tsx');
const details = read('../src/components/TvDetails.tsx');
const settings = read('../src/components/SettingsView.tsx');
const app = appText();
const types = read('../src/types.ts');
const tvService = read('../src/services/tv.ts');
const library = componentText('library', 'game');
const adaptive = componentText('game');

check('Stardeck has no top bar, and Deck and Library float on the picture as pills',
  !css.includes('.orbit-deck-topbar') && tv.includes('data-tv-pills') &&
    tv.includes('orbit-deck-pillbtn') && css.includes('.orbit-deck-pills'));

check('Escape opens a hamburger menu with desktop mode and Quit Orbit actions inside it',
  css.includes('.orbit-deckside') && /justify-content: flex-start/.test(css) &&
    tv.includes('aria-label="Stardeck menu"') && tv.includes('className="orbit-deck-hamburger"') &&
    tv.slice(tv.indexOf('function StardeckMenu'), tv.indexOf('function MenuButton')).includes('Desktop mode') &&
    tv.slice(tv.indexOf('function StardeckMenu'), tv.indexOf('function MenuButton')).includes('Quit Orbit') &&
    !tv.includes('aria-label="Quit Orbit"') && !tv.includes('aria-label="Return to desktop mode"') &&
    !tv.includes('Reset Stardeck to its defaults') && tv.includes('Orbit settings') && tv.includes('Add a game'));

check('a press on a cover opens the full details page, not a floating sheet',
  tv.includes('openDetails(game);') && tv.includes('const openDetails') &&
    !tv.includes('GameSheet') && !tv.includes('orbit-deck-stage'));

check('the full page carries Back, Play, the star and the game settings',
  details.includes('data-tv-action="back"') && details.includes('data-tv-action="play"') &&
    details.includes('data-tv-action="favourite"') && details.includes('data-tv-action="edit"'));

check('the room is lit by the selected game’s cover, blurred and cross-fading',
  tv.includes('function DeckBackdrop') && css.includes('.orbit-deckbackdrop-layer') &&
    /\.orbit-deckbackdrop-layer \{[^}]*filter: blur\(\d+px\)/.test(css) && css.includes('@keyframes deck-backdrop-in'));

check('artwork on a game page can be turned off',
  types.includes('adaptiveBackground?: boolean') && settings.includes('Artwork on game pages') && adaptive.includes('showArtwork'));

// Round eleven took the plates off the flat pages and put one where the type
// really is over a picture: the game's hero and Stardeck's own overlays.
check('type over Stardeck artwork gets a plate behind it, and a page title does not',
  css.includes('.orbit-deck-plate') && !/\.orbit-pagehead \{[^}]*backdrop-filter/.test(css));

check('the settings rail is a column of icon tiles and the search filters it',
  settings.includes("icon: Palette") && settings.includes('orbit-setnav-icon') &&
    settings.includes('matchingSections') && settings.includes('shownSections') &&
    !settings.includes('searchResults.map') && css.includes('.orbit-setnav-icon'));

check('the window’s placement survives Stardeck, so leaving never hands back a fullscreen box',
  tvService.includes("const BOUNDS_KEY = 'orbit.window.bounds'") &&
    tvService.includes('rememberBounds(previousNativeBounds)') &&
    tvService.includes('previousNativeBounds ?? savedBounds()'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
