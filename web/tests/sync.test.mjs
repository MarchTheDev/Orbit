/** Library sync: what the settings give and take, and games that come over. */
import { applyExtras, collectExtras, settleSynced } from '../src/utils/syncExtras.ts';
import { broughtLine } from '../src/hooks/useSync.ts';
import { fmtAgo } from '../src/utils/format.ts';
import { checker } from './dom.mjs';

const { check, done } = checker();
const look = (id, name) => ({ id, name });
const game = (id, title, launch = { kind: 'none' }, more = {}) => ({ id, title, launch, planned: false, exePath: null, installDir: null, coverPath: null, ...more });

const settings = {
  theme: 'dusk', fontFamily: 'sofia', customThemes: [look('mine', 'Mine')],
  libraryViews: [{ id: 'short', name: 'Short', query: {} }],
  backlogOn: ['a', 'gone'], backlogOff: ['b'], journalOn: [], journalOff: [],
};
const told = collectExtras(settings, [game('a', 'A'), game('b', 'B')]);
check('lists go along by game, without games that are gone', JSON.stringify(told.lists) === JSON.stringify({ a: { backlog: 'on' }, b: { backlog: 'off' } }));
check('looks and views go one by one', told.settings['look:mine'].name === 'Mine' && told.views.short.name === 'Short');
check('nothing told changes nothing', JSON.stringify(applyExtras(settings, { settings: {}, views: {}, lists: {} })) === '{}');

const taken = applyExtras(settings, {
  settings: { theme: 'mine', 'look:mine': null, 'look:new': look('new', 'New') },
  views: { short: null, long: { id: 'long', name: 'Long', query: {} } },
  lists: { a: { backlog: 'off' }, b: { backlog: 'on' } },
});
check('looks are added and removed', taken.customThemes.map((theme) => theme.id).join() === 'new' && taken.theme === 'mine');
check('so are views', taken.libraryViews.map((view) => view.id).join() === 'long');
check('a game moves from one side of a list to the other', taken.backlogOn.join() === 'gone,b' && taken.backlogOff.join() === 'a');
check('a list nobody mentioned is left alone', !('journalOn' in taken));

const have = [game('synced-1', 'Elden Ring', undefined, { coverPath: 'cover.png' }), game('own', 'Hades')];
const exe = { kind: 'executable', path: 'C:/er.exe', args: '', workingDir: null };
const settled = settleSynced(have, [game('new', 'ELDEN RING™', exe, { installDir: 'C:/er' }), game('new2', 'Hades', exe), game('new3', 'Elden Ring', exe)]);
check('a game that came over is given its program, once', settled.found.length === 1 && settled.found[0].id === 'synced-1' && settled.found[0].patch.installDir === 'C:/er');
check('and keeps its cover', settled.found[0].patch.coverPath === 'cover.png');
check('everything else is new', settled.fresh.map((item) => item.id).join() === 'new2,new3');

check('what came over reads as a sentence', broughtLine({ games: 1, sessions: 2, journal: 0, changes: 3 }) === '1 game, 2 sessions and 3 other changes came over');
check('and nothing is nothing', broughtLine({ games: 0, sessions: 0, journal: 0, changes: 0 }) === null);
check('times are short', fmtAgo(0, 30_000) === 'just now' && fmtAgo(0, 60_000) === '1 minute ago' && fmtAgo(0, 50 * 3600_000) === '2 days ago');
done();
