/** What the shelf shows, what a saved view keeps, and what Undo puts back. */
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { EVERYTHING, normalizeQuery, queryLibrary, sameQuery, storyProgress } from '../src/utils/libraryQuery.ts';
import { planBulkEdit } from '../src/utils/bulkEdit.ts';
import { pressStar, ratingText } from '../src/utils/rating.ts';
import { reportIsStale, reportLine } from '../src/utils/protonDb.ts';
import { DEFAULT_DISPLAY, readDisplay } from '../src/hooks/useLibraryDisplay.ts';
import { toastStay } from '../src/components/shell/Toasts.tsx';
import { backlogMenu, libraryMenu } from '../src/utils/gameMenu.ts';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  }
}

const base = SAMPLE_GAMES.find((game) => !game.planned);
const make = (id, patch = {}) => ({ ...base, myRating: 0, id, title: id, favorite: false, hidden: false, planned: false, status: 'playing', playSecs: 0, sessionCount: 0, ...patch });
const games = [
  make('Beta', { favorite: true, playSecs: 7200, meta: { ...base.meta, genres: ['RPG '] } }),
  make('Alpha', { hidden: true }),
  make('Gamma', { status: 'completed', playSecs: 60 }),
  make('Delta', { planned: true }),
];
const ids = (query, text, order) => queryLibrary(games, { ...EVERYTHING, ...query }, text, order).map((game) => game.id).join();

check('hidden and planned games stay off the shelf', ids({}) === 'Beta,Gamma', ids({}));
check('the Hidden view shows only hidden games', ids({ filter: 'hidden' }) === 'Alpha');
check('filters narrow together', ids({ filter: 'favorites', played: true, genre: 'rpg' }) === 'Beta' && ids({ filter: 'favorites', status: 'completed' }) === '');
check('search ignores case', ids({}, ' GAM') === 'Gamma');
check('playtime puts the most played first', ids({ sort: 'playtime' }) === 'Beta,Gamma');
check('games not arranged yet wait at the end', ids({ sort: 'manual' }, '', ['Gamma']) === 'Gamma,Beta');

check('a damaged saved view still opens', sameQuery(normalizeQuery({ sort: 'nonsense', status: 'lost', played: 'yes', start: 4 }), EVERYTHING) && sameQuery(normalizeQuery(null), EVERYTHING));
const kept = { ...EVERYTHING, genre: 'RPG', played: false, sort: 'size' };
check('a saved view survives being stored', sameQuery(normalizeQuery(JSON.parse(JSON.stringify(kept))), kept));

const before = [make('a', { status: 'backlog' }), make('b'), make('c', { favorite: true })];
const { apply, undo } = planBulkEdit(before, { status: 'playing', favorite: true });
const patched = (list, changes) => list.map((game) => ({ ...game, ...changes.find((change) => change.id === game.id)?.patch }));
const after = patched(before, apply);
check('one edit reaches every selected game', after.every((game) => game.status === 'playing' && game.favorite));
check('a game that already matches is left alone', !apply.some((change) => change.id === 'c'));
check('undo restores every game', JSON.stringify(patched(after, undo)) === JSON.stringify(before));

const storage = (values) => ({ getItem: (key) => values[key] ?? null });
check('a new library uses the default look', JSON.stringify(readDisplay(storage({}))) === JSON.stringify(DEFAULT_DISPLAY));
const old = readDisplay(storage({ 'orbit.library.shape': '1:1', 'orbit.library.corners': 'melted', 'orbit.library.display': '{broken' }));
check('cover choices from before 1.3 are kept, and unknown ones ignored', old.shape === '1:1' && old.corners === DEFAULT_DISPLAY.corners);

check('a question waits, an undo and a note leave', toastStay({ text: 'x', actions: [{}] }) === null && toastStay({ text: 'x', actions: [{}], brief: true }) === 8000 && toastStay({ text: 'Saved' }) >= 2600);
check('story progress stops at a full ring', storyProgress(make('x', { playSecs: 360000, hltb: { main: 10 } })) === 1 && storyProgress(make('x', { hltb: null })) === null);

check('your ratings sort and filter the shelf', (() => {
  const rated = [make('low', { myRating: 5 }), make('top', { myRating: 9 }), make('new')];
  const list = (query) => queryLibrary(rated, { ...EVERYTHING, ...query }).map((game) => game.id).join();
  return list({ sort: 'rating' }) === 'top,low,new' && list({ rated: 'high' }) === 'top' && list({ rated: 'none' }) === 'new';
})());
const rerate = planBulkEdit([make('a'), make('b', { myRating: 8 })], { myRating: 8 });
check('rating several games can be undone', rerate.apply.length === 1 && rerate.undo[0].patch.myRating === 0);
check('a mouse rates by the half it lands on, and the same half again clears it', pressStar(0, 4, 'left') === 7 && pressStar(7, 4, 'right') === 8 && pressStar(8, 4, 'right') === 0);
check('a controller steps whole, half, none', pressStar(0, 4, null) === 8 && pressStar(8, 4, null) === 7 && pressStar(7, 4, null) === 0);
check('ratings read as words', ['Not rated', '½ star', '1 star', '4½ stars'].join() === [0, 1, 2, 9].map(ratingText).join());

const report = { appId: 7, tier: 'gold', lately: 'platinum', total: 321, at: new Date().toISOString() };
const onLinux = make('proton', { launch: { kind: 'steam', appId: 7 }, meta: { ...base.meta, proton: report } });
check('a ProtonDB answer filters the shelf', queryLibrary([onLinux, games[0]], { ...EVERYTHING, proton: 'gold' }).length === 1 && queryLibrary([onLinux, games[0]], { ...EVERYTHING, proton: 'unknown' })[0].id === 'Beta');
check('it is asked again after a month, or when the game is matched to another page',
  !reportIsStale(onLinux) && reportIsStale(onLinux, Date.now() + 31 * 864e5) && reportIsStale({ ...onLinux, launch: { kind: 'steam', appId: 8 } }));
check('it reads as a sentence', reportLine(report) === 'Runs perfectly after small changes, from 321 reports. Lately Platinum.');

const labels = (items) => items.map((item) => item.label);
check('the library menu can play, hide and remove', ['Play', 'Hide from library', 'Remove from library…'].every((label) => labels(libraryMenu(games[0], {})).includes(label)));
check('the backlog menu never starts a game', !labels(backlogMenu(games[0], {})).includes('Play'));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
