/**
 * TV mode, from the sofa: arrows, a real keyboard and a controller.
 *
 * jsdom lays nothing out, so each control is given a place here: the buttons at
 * the top on one line, the game's own buttons below them, then the covers.
 */
import { DEFAULT_PAD_MAP } from '../src/utils/padMap.ts';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { TvMode } from '../src/components/tv/TvMode.tsx';
import { useGamepad } from '../src/hooks/useGamepad.ts';
import { enterFullscreen, fullscreenError, leaveFullscreen } from '../src/services/tv.ts';
import { checker, openDom } from './dom.mjs';

const { check, done } = checker();
const dom = openDom();

const LINES = [['.orbit-tv-top', 0], ['.orbit-tv-actions', 100], ['.orbit-tv-keys', 200], ['.orbit-tv-row', 300], ['.orbit-tv-grid', 300], ['.orbit-tv-options', 0]];
window.HTMLElement.prototype.getBoundingClientRect = function box() {
  const [selector, top] = LINES.find(([name]) => this.closest(name)) ?? [null, 0];
  const group = selector && this.closest(selector);
  const at = group ? [...group.querySelectorAll('button')].indexOf(this) : 0;
  const left = selector === '.orbit-tv-options' ? 0 : at * 100;
  const y = selector === '.orbit-tv-options' ? at * 50 : top;
  return { left, right: left + 90, top: y, bottom: y + 40, width: 90, height: 40, x: left, y };
};

const wait = (ms = 20) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const key = (name) => act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })));
const pad = (name) => act(async () => window.dispatchEvent(new window.CustomEvent(name)));
const press = (el) => act(async () => el.click());
const focus = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent;
const title = () => document.querySelector('h1')?.textContent;
const covers = () => [...document.querySelectorAll('[data-tv-cover]')].map((el) => el.getAttribute('aria-label'));

const game = (title, patch = {}) => ({ ...SAMPLE_GAMES[1], id: title, title, planned: false, hidden: false, inLibrary: true, lastPlayed: null, launch: { kind: 'exe', path: '/x' }, ...patch });
const library = [
  game('Middle', { lastPlayed: '2026-10-18T10:00:00Z' }),
  game('Latest', { lastPlayed: '2026-10-20T10:00:00Z' }),
  game('Never'),
  game('Wish', { planned: true, inLibrary: false }),
];
const calls = { play: [], stop: 0, exit: 0, edit: [], star: [] };
const root = createRoot(document.getElementById('root'));
let mounts = 0;
const open = async (runningId = null, games = library) => {
  localStorage.clear();
  Object.assign(calls, { play: [], stop: 0, exit: 0, edit: [], star: [] });
  await act(async () => root.render(createElement(TvMode, {
    pad: { map: DEFAULT_PAD_MAP, names: 'xbox' },
    key: ++mounts, games, runningId, sound: undefined, setSound: () => {},
    onPlay: ({ id }) => calls.play.push(id), onStop: () => { calls.stop += 1; }, onExit: () => { calls.exit += 1; },
    onOpenSettings: () => {}, onAddGame: () => {}, onEditGame: ({ id }) => calls.edit.push(id), onToggleFavorite: (id) => calls.star.push(id), onPower: () => {},
  })));
};

console.log('home');
await open();
check('it opens on the game played last, with its cover in focus', title() === 'Latest' && focus() === 'Latest', `${title()} ${focus()}`);
check('games that are only planned are not there', covers().join() === 'Latest,Middle,Never', covers().join());
await key('ArrowRight');
check('right moves to the next cover, and the page follows', title() === 'Middle' && focus() === 'Middle');
await key('ArrowUp');
check('up reaches the buttons of the game', focus() === 'Play' || focus() === 'Details', focus());
await key('ArrowDown');
check('down comes back to the cover it left', focus() === 'Middle' && title() === 'Middle');
await key('ArrowRight');
await key('ArrowRight');
check('the end of the row is the end', focus() === 'Never');
await press(document.activeElement);
check('choosing a cover plays it', calls.play.join() === 'Never');
await key('Escape');
check('back on Home points at the way out, and does not take it', focus() === 'Leave TV mode' && calls.exit === 0);
await key('Escape');
check('and back again returns to the game', focus() === 'Never' && calls.exit === 0);

console.log('details, all games and search');
await pad('orbit-pad-details');
check('Y opens the page of the game', title() === 'Never' && covers().length === 0 && document.body.textContent.includes('How long it takes'));
await key('Escape');
check('back closes it, on the same game', focus() === 'Never');
await pad('orbit-pad-page');
check('RB shows every game', title().startsWith('All games') && covers().length === 3);
await press(document.querySelector('[aria-label="Middle"]'));
check('there a press opens the page instead of starting the game', calls.play.length === 1 && title() === 'Middle');
await key('Escape');
await key('Escape');
check('back walks all the way home', title() === 'Middle' || title() === 'Latest');
await key('n');
check('typing on a keyboard searches at once', document.querySelector('[data-tv-typed]')?.textContent === 'n' && covers()[0] === 'Never', covers().join());
await key('Backspace');
check('Backspace takes the letter back', document.querySelector('[data-tv-typed]')?.textContent === 'Search');
await press([...document.querySelectorAll('.orbit-tv-keys button')].find((el) => el.textContent === 'm'));
check('the keys on the screen type too', covers()[0] === 'Middle');
await key('Escape');

console.log('while a game runs');
await open('Middle');
check('the running game is named, and Start stops it', document.querySelector('[role="status"]')?.textContent.includes('Playing Middle'));
await pad('orbit-pad-play');
check('Start stops the session', calls.stop === 1 && calls.play.length === 0);

await open(null, []);
check('an empty library offers a way to add a game', title() === 'No games yet' && focus() === 'Add a game');

console.log('leaving fullscreen gives the window back');

let asked = 0;
let gaveBack = 0;
window.document.documentElement.requestFullscreen = async () => {
  asked += 1;
};
window.document.exitFullscreen = async () => {
  gaveBack += 1;
};
check('the whole screen is asked for', (await enterFullscreen()) === true && asked === 1);
await leaveFullscreen();
check('and given back on the way out', gaveBack === 1);
window.document.documentElement.requestFullscreen = async () => {
  throw new Error('denied');
};
check('a browser that refuses leaves nothing broken',
  (await enterFullscreen()) === false && fullscreenError() === 'denied');
const before = gaveBack;
await leaveFullscreen();
check('leaving something that was never entered is not an error', gaveBack === before);

console.log('a controller');
let state = { connected: true, buttons: Array(16).fill(false), axes: [0, 0, 0, 0] };
const button = async (index) => {
  state = { ...state, buttons: state.buttons.map((_, at) => at === index) };
  await wait(140);
  state = { ...state, buttons: Array(16).fill(false) };
  await wait(120);
};
await open();
// jsdom says it is Linux, where the window is asked for the controller.
window.__TAURI__ = { core: { invoke: async () => state }, event: { listen: async () => () => {} } };
window.document.hasFocus = () => true;
const Pad = () => { useGamepad(); return null; };
const padRoot = createRoot(document.body.appendChild(document.createElement('div')));
await act(async () => padRoot.render(createElement(Pad)));
await wait(140);
check('a controller at rest moves nothing', focus() === 'Latest');
await button(15);
check('right on the d-pad moves one cover', focus() === 'Middle', focus());
await button(0);
check('A plays it', calls.play.join() === 'Middle', calls.play.join());
await button(3);
check('Y opens its page', covers().length === 0 && title() === 'Middle');
await button(1);
check('B goes back', focus() === 'Middle' && calls.exit === 0, focus());
await button(2);
check('X opens search', !!document.querySelector('[data-tv-typed]'));

await act(async () => {
  padRoot.unmount();
  root.unmount();
});
dom.close();
done();
