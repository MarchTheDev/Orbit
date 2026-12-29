import { cssText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { SAMPLE_GAMES } from '../src/data/sampleGames.ts';

const css = cssText();
const settingsSrc = componentText('settings');
const dragSrc = readFileSync(new URL('../src/hooks/useDragReorder.ts', import.meta.url), 'utf8');
const paletteSrc = readFileSync(new URL('../src/components/CommandPalette.tsx', import.meta.url), 'utf8');

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:5173/',
});
const globalNames = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'localStorage',
  'requestAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
];
const previousGlobals = new Map(globalNames.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window });
Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
Object.defineProperty(globalThis, 'HTMLElement', { configurable: true, value: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'HTMLInputElement', { configurable: true, value: dom.window.HTMLInputElement });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: dom.window.localStorage });
Object.defineProperty(globalThis, 'requestAnimationFrame', {
  configurable: true,
  value: (cb) => setTimeout(cb, 0),
});
dom.window.Node.prototype.attachEvent = () => {};
dom.window.Node.prototype.detachEvent = () => {};
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });

const { act, createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { applyTheme, THEMES } = await import('../src/data/themes.ts');
const { CommandPalette } = await import('../src/components/CommandPalette.tsx');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  }
}

console.log('polish round 2 checks');


// 2. Period control contrast & --c-on-accent luminance
check('no undefined --c-onaccent variable remains in CSS', !css.includes('var(--c-onaccent)'));
applyTheme('orbital');
check(
  'Orbital bright lime accent gets dark ink on accent',
  document.documentElement.style.getPropertyValue('--c-on-accent') === '#141a06',
);
applyTheme('custom-bright', [
  {
    ...THEMES[0],
    id: 'custom-bright',
    name: 'Custom Bright',
    accent: '#fef08a',
    onAccent: undefined,
  },
]);
check(
  'bright custom accent without explicit onAccent computes dark ink',
  document.documentElement.style.getPropertyValue('--c-on-accent') === '#14161a',
);

// 3. Official metadata source brand icons
check(
  'MetadataSources uses official simple-icons brand paths',
  settingsSrc.includes("from 'simple-icons'") &&
    settingsSrc.includes('siSteam.path') &&
    settingsSrc.includes('siLutris.path') &&
    settingsSrc.includes('siRetroarch.path') &&
    settingsSrc.includes('siProtondb.path') &&
    settingsSrc.includes('siIgdb.path'),
);





check(
  'useDragReorder animates sibling displacement with translate3d during drag',
  dragSrc.includes('applyLivePreview') &&
    dragSrc.includes('translate3d(') &&
    dragSrc.includes('200ms cubic-bezier(0.2, 0, 0, 1)'),
);



check(
  'CommandPalette GamePreview omits game Status row on the right pane',
  !paletteSrc.slice(paletteSrc.indexOf('function GamePreview')).includes('>Status<'),
);



// 8. Smart CommandPalette (`play:`, filtering, launch, and Level 2 game actions)
const root = createRoot(document.getElementById('root'));
let playedId = null;
let editedId = null;
let closedCount = 0;

const testGames = SAMPLE_GAMES.slice(0, 4).map((g, idx) => ({
  ...g,
  id: `g-${idx}`,
  title: idx === 0 ? 'Hades' : idx === 1 ? 'Hollow Knight' : idx === 2 ? 'Celeste' : 'Elden Ring',
  planned: false,
  inLibrary: true,
  hidden: false,
}));

const renderPalette = async (initialQuery) => {
  await act(async () => {
    root.render(
      createElement(CommandPalette, {
        open: true,
        initialQuery,
        games: testGames,
        onClose: () => {
          closedCount += 1;
        },
        onPage: () => {},
        onGame: () => {},
        onEditGame: (id) => {
          editedId = id;
        },
        onUpdateGame: () => {},
        onSettings: () => {},
        onAdd: () => {},
        onAddFolder: () => {},
        onPlay: (id) => {
          playedId = id;
        },
      }),
    );
  });
};

await renderPalette('play:');
check(
  'typing "play:" shows Play game mode badge and lists playable games',
  document.body.textContent.includes('Play game') &&
    document.body.textContent.includes('Play Hades') &&
    document.body.textContent.includes('Play Hollow Knight'),
);

await renderPalette('play: hollow');
check(
  'typing "play: hollow" narrows playable games to Hollow Knight',
  document.body.textContent.includes('Play Hollow Knight') &&
    !document.body.textContent.includes('Play Celeste'),
);

const dialog = document.querySelector('[role="dialog"]');
await act(async () => {
  dialog.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
check('pressing Enter in play: mode launches the selected game', playedId === 'g-1' && closedCount === 1);

await renderPalette('celeste settings');
check(
  'trailing verb "celeste settings" offers Celeste settings…',
  document.body.textContent.includes('Celeste settings…'),
);
await act(async () => {
  document.querySelector('[role="dialog"]').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
check('pressing Enter on "celeste settings" opens GameEditDialog for Celeste', editedId === 'g-2');

await renderPalette('elden');
const drillBtn = document.querySelector('[aria-label="Actions for Elden Ring"]');
check('game row exposes Level 2 drilldown button', Boolean(drillBtn));
await act(async () => {
  drillBtn?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
});
check(
  'drilling into a game shows its Level 2 actions and status options',
  document.body.textContent.includes('Move to Playing') &&
    document.body.textContent.includes('Edit game settings…'),
);

await act(async () => root.unmount());
dom.window.close();
for (const name of globalNames) {
  const descriptor = previousGlobals.get(name);
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else delete globalThis[name];
}
globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
