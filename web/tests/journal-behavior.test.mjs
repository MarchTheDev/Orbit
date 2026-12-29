/** Writing in the Journal: only the day has to be there. */
import { createRoot } from 'react-dom/client';
import { act, createElement } from 'react';
import { appText } from './source.mjs';
import { checker, openDom } from './dom.mjs';
import { EntryEditor } from '../src/components/journal/EntryEditor.tsx';
import { useJournal } from '../src/hooks/useJournal.ts';

const { check, done } = checker();
const dom = openDom();
const app = appText();
// Orbit writes one line on the very first launch of a game, in the backend, and
// never again: one per press of Play used to fill the page.
check('starting a game never writes an entry of its own',
  !app.includes("'Started playing'") && !app.includes('addGameLog') && app.includes("dispatchEvent(new Event('orbit-journal-changed'))"));

const root = createRoot(document.getElementById('root'));
const saved = [];
const show = (entry) => act(async () => root.render(createElement(EntryEditor, {
  key: entry ? 'old' : 'new', entry, onSave: async (text) => saved.push(text), onCancel: () => {}, onDirty: () => {},
})));
const submit = () => act(async () => document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));

await show();
await submit();
check('a new entry has no day until one is chosen, and says so', saved.length === 0 && document.body.textContent.includes('Choose the day'));
const at = new Date(2026, 9, 5, 20, 30).getTime() / 1000;
await show({ id: 1, gameId: 'g', at, secs: 0, note: 'Beat the boss', details: '' });
await submit();
check('an entry with a day saves without a length of time', saved.length === 1 && saved[0].secs === 0 && saved[0].at === at, JSON.stringify(saved));

let listening = 0;
const listen = window.addEventListener.bind(window);
window.addEventListener = (name, ...rest) => {
  if (name === 'orbit-journal-changed') listening += 1;
  listen(name, ...rest);
};
const Probe = () => { useJournal([]); return null; };
await act(async () => root.render(createElement(Probe)));
check('the Journal reads itself again when an entry is saved elsewhere', listening === 1);

await act(async () => root.unmount());
dom.close();
done();
