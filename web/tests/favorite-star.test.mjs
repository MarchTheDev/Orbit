import { JSDOM } from 'jsdom';
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { CoverShelf } from '../src/components/library/CoverShelf.tsx';
import { GameList } from '../src/components/library/GameList.tsx';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>');
const globalNames = ['window', 'document', 'navigator', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
const previousGlobals = new Map(globalNames.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  }
}

const game = { ...SAMPLE_GAMES[0], id: 'favorite-test', title: 'Favorite Test', favorite: true };
const root = createRoot(document.getElementById('root'));
const noop = () => {};
const display = { layout: 'covers', shape: '3:4', corners: 'soft', label: 'title-info', fit: 'auto' };
const actions = (onToggleFavorite = noop) => ({ onOpen: noop, onPlay: noop, onStop: noop, onEdit: noop, onSelect: noop, onToggleFavorite });
const props = { runningId: null, selecting: false, isSelected: () => false, actions: actions() };

async function verify(component, viewName, extra) {
  await act(async () => {
    root.render(createElement(component, {
      ...props,
      games: [{ ...game, favorite: false }],
      ...extra,
    }));
  });
  const initialEmptyStar = document.querySelector(`[aria-label="Add ${game.title} to favorites"]`);
  check(`${viewName} keeps a never-favorited game's quick star available`,
    !!initialEmptyStar && !initialEmptyStar.className.includes('pointer-events-none'));

  await act(async () => {
    root.render(createElement(component, { ...props, games: [game], ...extra }));
  });
  const before = document.querySelector(`[aria-label="Remove ${game.title} from favorites"]`);
  await act(async () => {
    root.render(createElement(component, {
      ...props,
      games: [{ ...game, favorite: false }],
      ...extra,
    }));
  });
  const after = document.querySelector(`[aria-label="Add ${game.title} to favorites"]`);
  check(`${viewName} turns the star back to an offer when a favorite is taken away`, !!before && !!after);
}

function ClickHarness({ component: Component, extra }) {
  const [favorite, setFavorite] = useState(true);
  return createElement(Component, {
    ...props,
    games: [{ ...game, favorite }],
    actions: actions(() => setFavorite((current) => !current)),
    ...extra,
  });
}

async function verifyClick(component, viewName, extra) {
  await act(async () => root.render(createElement(ClickHarness, { component, extra, key: viewName })));
  const button = document.querySelector(`[aria-label="Remove ${game.title} from favorites"]`);
  await act(async () => {
    button?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }));
  });
  const offered = document.querySelector(`[aria-label="Add ${game.title} to favorites"]`);
  check(`${viewName} answers a press on the star at once`, !!button && !!offered);
}

console.log('the favorite star on the shelf and in the list');
await verify(CoverShelf, 'Shelf', { display, width: 160 });
await verify(GameList, 'List', {});
await verifyClick(CoverShelf, 'Shelf', { display, width: 160 });
await verifyClick(GameList, 'List', {});
await act(async () => root.unmount());
dom.window.close();
for (const name of globalNames) {
  const descriptor = previousGlobals.get(name);
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else delete globalThis[name];
}
globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
