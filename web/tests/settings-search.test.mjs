/** Everything Settings search names has a row on the page it opens. */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { DEFAULT_SETTINGS, SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { Settings } from '../src/components/settings/Settings.tsx';
import { SEARCH_ITEMS, SECTIONS, anchorFor, searchSettings, sectionFor } from '../src/components/settings/sections.ts';
import { checker, openDom } from './dom.mjs';

const { check, done } = checker();
const dom = openDom();
const root = createRoot(document.getElementById('root'));
const open = (id) => act(async () => root.render(createElement(Settings, {
  key: id, section: { id }, settings: DEFAULT_SETTINGS, setSettings: () => {}, games: SAMPLE_GAMES, update: null,
  onNavigate: () => {}, onOpenThemeManager: () => {}, onFoundUpdate: () => {},
})));

const missing = [];
for (const section of SECTIONS) {
  await open(section.id);
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  for (const item of SEARCH_ITEMS) if (item.section === section.id && !document.getElementById(anchorFor(item.label))) missing.push(item.label);
}
check('every result leads to a row that is there', missing.length === 0, missing.join(', '));
check('a link to a section from before still lands', sectionFor('orbit-backlog') === 'orbit-library' && sectionFor('orbit-shortcuts') === 'orbit-overlay' && sectionFor('nothing') === null);
check('search finds a setting by what people call it', searchSettings('dark').some((item) => item.label === 'Theme'));
check('on Linux the overlay is one row, not a list of controls that do nothing',
  searchSettings('overlay', true).filter((item) => item.section === 'orbit-overlay').map((item) => item.label).join() === 'Overlay in games');

Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (X11; Linux x86_64)' });
Object.defineProperty(window.navigator, 'platform', { configurable: true, value: 'Linux x86_64' });
window.__TAURI__ = { core: { invoke: async () => null }, event: { listen: async () => () => {} } };
await open('orbit-overlay');
check('and its page says why, without a switch',
  document.body.textContent.includes('turned off on Linux for now') && !document.querySelector('.orbit-setgroup [role="switch"]'));

await act(async () => root.unmount());
dom.close();
done();
