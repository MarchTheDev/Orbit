import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';
import { Storage } from '../src/components/storage/Storage.tsx';
import { checker, openDom } from './dom.mjs';

const { check, done } = checker();
const dom = openDom();
const calls = [];
const answers = { list_drives: [], cached_sizes: {} };
window.__TAURI__ = {
  core: {
    invoke: async (command, args) => {
      calls.push({ command, args });
      return command in answers ? answers[command] : null;
    },
  },
  event: { listen: async () => () => {} },
};

console.log('open a game folder from Storage');
const game = { ...SAMPLE_GAMES[0], installDir: 'D:\\Games\\Example', drive: 'D:' };
const root = createRoot(document.getElementById('root'));
await act(async () => root.render(createElement(Storage, {
  games: [game], folders: [], setFolders: () => {}, onOpen: () => {}, onMove: () => {}, onImport: () => {},
})));
await act(async () => document.querySelector(`[aria-label="Open the folder of ${game.title}"]`)?.click());
check('the folder button opens the install folder',
  calls.some(({ command, args }) => command === 'open_game_folder' && args.path === game.installDir));
check('it opens the folder instead of selecting it in Explorer', !calls.some(({ command }) => command === 'reveal_in_explorer'));
check('opening the page never scans a drive by itself',
  !calls.some(({ command }) => /scan|folder_programs/.test(command)), calls.map(({ command }) => command).join());

await act(async () => root.unmount());
dom.close();
done();
