/** The top bar shows five places, and every page belongs to exactly one. */
import { PLACES, ROOMS, neighbourPage, placeOf } from '../src/data/places.ts';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  }
}

const pages = ROOMS.map((room) => room.page);
check('the bar has five places', PLACES.map((place) => place.label).join() === 'Library,Plan,Activity,Storage,Settings');
check('no page from before was lost',
  ['library', 'backlog', 'statistics', 'sessions', 'logs', 'album', 'storage', 'saves', 'settings'].every((page) => pages.includes(page)));
check('no page is in two places', new Set(pages).size === pages.length);
check('a page knows its place', placeOf('logs').id === 'activity' && placeOf('saves').id === 'storage');
check('the shoulder buttons walk every page and come round again',
  pages.reduce((page) => neighbourPage(page, 'right'), 'library') === 'library' && neighbourPage('library', 'left') === 'settings');

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
