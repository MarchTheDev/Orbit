/** The sums and orders behind the pages, on their own. */
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { DIAL, clampMinutes, gamesForTime } from '../src/utils/timeFit.ts';
import { hoursLeft, matchesBoard, pickOne, sortBoard } from '../src/utils/backlogBoard.ts';
import { plannedGame } from '../src/utils/planning.ts';
import { binSessions, rankGames } from '../src/utils/playtime.ts';
import { placeBefore } from '../src/utils/reorder.ts';
import { driveUse } from '../src/utils/driveUse.ts';
import { copyWhen, keepHiddenSlots, savesInOrder } from '../src/utils/saveList.ts';
import { orderedForTv, playableGames, searchTv } from '../src/utils/tvGames.ts';
import { checker } from './dom.mjs';

const { check, done } = checker();
const base = { ...SAMPLE_GAMES[1], planned: false, hidden: false, inLibrary: true, favorite: false, manualPlaySecs: 0, lastPlayed: null };
const game = (id, patch = {}) => ({ ...base, id, title: id, playSecs: 0, sessionCount: 0, hltb: undefined, status: 'backlog', ...patch });
const ids = (list) => list.map((entry) => entry.id).join();

console.log('how long have you got');
check('the dial keeps to its steps and its ends', clampMinutes(1) === DIAL.min && clampMinutes(999) === DIAL.max && clampMinutes(62) === 60);
const nearlyDone = game('nearly', { status: 'playing', playSecs: 9.5 * 3600, sessionCount: 5, hltb: { main: 10 } });
const marathon = game('marathon', { status: 'playing', playSecs: 40 * 3600, sessionCount: 10, hltb: { main: 100 } });
const fits = gamesForTime([marathon, nearlyDone, game('done', { status: 'completed' }), game('secret', { hidden: true })], 60);
check('a game you could finish tonight comes first', fits[0]?.game.id === 'nearly', JSON.stringify(fits.map((fit) => fit.reason)));
check('a game played four hours at a time is not offered for one', !fits.some((fit) => fit.game.id === 'marathon'));
check('finished and hidden games are left out', fits.length === 1);

console.log('the Backlog board');
const short = game('short', { hltb: { main: 5 } });
const long = game('long', { hltb: { main: 60 }, playSecs: 10 * 3600 });
const unknown = game('unknown');
check('hours left never go below nothing', hoursLeft(long) === 50 && hoursLeft(game('x', { hltb: { main: 1 }, playSecs: 7200 })) === 0 && hoursLeft(unknown) === null);
check('shortest first puts the shortest first', sortBoard([long, short], 'shortest', [])[0].id === 'short');
check('a dragged order is kept', ids(sortBoard([short, long, unknown], 'mine', ['unknown', 'long', 'short'])) === 'unknown,long,short');
check('the length filter splits quick from long', matchesBoard(short, { query: '', length: 'quick', favorites: false }) && !matchesBoard(long, { query: '', length: 'quick', favorites: false }));
check('picking again offers another game', pickOne([short, long], 'short').id === 'long' && pickOne([], null) === null);
check('a card dropped before another lands there', placeBefore(['a', 'b', 'c'], 'c', 'a', ['a', 'b']).join() === 'c,a,b');
check('a card dropped at the end of a column follows its last card', placeBefore(['a', 'b', 'c'], 'a', null, ['b']).join() === 'b,a,c');

console.log('planning');
const plan = plannedGame({ name: '  New Game  ', appId: 42 });
check('a planned game waits on the Backlog under its own name', plan?.title === 'New Game' && plan.planned === true && plan.status === 'backlog' && plan.meta?.steamAppId === 42);
check('nothing is planned without a name', plannedGame({ name: '   ' }) === null);

console.log('time played');
const now = new Date(2026, 10, 16, 12);
const at = (day, hour = 10) => new Date(2026, 10, day, hour).getTime() / 1000;
const bins = binSessions([
  { startedAt: at(16), durationSecs: 600, gameId: 'a' },
  { startedAt: at(16, 0), durationSecs: 60, gameId: 'b' },
  { startedAt: at(10), durationSecs: 300, gameId: 'b' },
  { startedAt: at(9), durationSecs: 9000, gameId: 'old' },
], 'week', now);
check('a week is seven bars, ending today', bins.length === 7 && bins[6].total === 660 && bins[0].total === 300);
check('a session before the week is not counted', rankGames(bins).map(([id]) => id).join() === 'a,b');

console.log('drives and saves');
const drives = [{ drive: 'D:', label: '', root: 'D:\\', total: 100, free: 40 }];
const [use] = driveUse([game('a', { installDir: 'D:\\Games\\A', drive: 'D:', sizeBytes: 30 }), game('b', { installDir: 'D:\\Games\\B', drive: 'D:', sizeBytes: 20 })], drives);
check('games are added up on the drive that holds them', use.key === 'D:' && use.gameBytes === 50 && use.games[0].id === 'a');
check('a hidden game keeps its place when the others are dragged', keepHiddenSlots(['a', 'h', 'b'], ['b', 'a'], ['h']).join() === 'b,h,a');
check('saves follow the dragged order, then the name', ids(savesInOrder([game('c'), game('b'), game('a')], ['c'])) === 'c,a,b');
check('a copy with no believable time says nothing', copyWhen({ path: '', at: 76561198 / 1e3, note: null }) === null);

console.log('TV mode');
const library = [game('Old', { lastPlayed: '2026-01-01T00:00:00Z' }), game('New', { lastPlayed: '2026-10-01T00:00:00Z' }), game('Any'),
  game('Wish', { planned: true, inLibrary: false }), game('Secret', { hidden: true })];
check('plans and hidden games are not offered on the sofa', ids(playableGames(library)) === 'Old,New,Any');
check('the game played last is first', ids(orderedForTv(library, 'recent')) === 'New,Old,Any');
check('or they go by name', ids(orderedForTv(library, 'az')) === 'Any,New,Old');
check('search finds a name from its first letters', searchTv(orderedForTv(library, 'recent'), 'ol')[0].id === 'Old' && searchTv(library, 'zzz').length === 0);
done();
