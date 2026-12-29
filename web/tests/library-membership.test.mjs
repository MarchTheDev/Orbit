import { appText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
import { inLibraryShelf, libraryCount, onBacklogPage, onJournalPage } from '../src/utils/library.ts';


let failures = 0;
function check(name, okay) {
  console.log(`  ${okay ? 'ok   ' : 'FAIL '}${name}`);
  if (!okay) failures += 1;
}

const installed = {
  id: 'installed', planned: false, inLibrary: true, installDir: 'D:/Games/Title', exePath: null,
  launch: { kind: 'none' }, sessionCount: 0, sizeBytes: 0, manualPlaySecs: 0,
};
const titleOnly = {
  id: 'title-only', planned: false, inLibrary: true, installDir: null, exePath: null,
  launch: { kind: 'none' }, sessionCount: 0, sizeBytes: 0, manualPlaySecs: 0,
};
const backlogOnly = {
  id: 'backlog-only', planned: false, inLibrary: false, installDir: null, exePath: null,
  launch: { kind: 'none' }, sessionCount: 0, sizeBytes: 0, manualPlaySecs: 0,
};
const planned = { ...backlogOnly, id: 'planned', planned: true };

console.log('Library and Backlog membership');
check('Library games only join the Backlog when membership was recorded on addition', !onBacklogPage(installed, true) && onBacklogPage(installed, false, ['installed']));
check('title-only Library entries use the same persistent membership rule', !onBacklogPage(titleOnly, true) && onBacklogPage(titleOnly, false, ['title-only']));
check('owned Backlog-only games stay there when sync is off', onBacklogPage(backlogOnly, false));
check('manual removal wins even when sync is on', !onBacklogPage(installed, true, [], ['installed']));
check('manual addition works even when sync is off', onBacklogPage(installed, false, ['installed'], []));
check('plans do not count as Library games or synced Backlog entries', !inLibraryShelf(planned) && !onBacklogPage(planned, true));
check('the Library count excludes a planned-only Backlog record', libraryCount([installed, planned]) === 1);
check('Journal membership remains after sync is turned off', onJournalPage(installed, false, ['installed']));
check('a new game without saved Journal membership stays out when sync is off', !onJournalPage(installed, false));
check('manual Journal membership works with sync off', onJournalPage(installed, false, ['installed']));
check('manual Journal removal wins with sync on', !onJournalPage(installed, true, [], ['installed']));
check('planned-only Backlog records can never appear in the Journal', !onJournalPage(planned, true, ['planned']));
check('Backlog-only owned records cannot appear in the Journal', !onJournalPage(backlogOnly, true, ['backlog-only']));
const logsView = componentText('journal');
const app = appText();
const gameDetail = componentText('game');
check('removing a game from the Journal uses the in-app confirmation and preserves logs and sessions', logsView.includes('<ConfirmDialog') && logsView.includes('`Remove ${ask.game.title} from the Journal?`') && logsView.includes('Its entries, notes, sessions and library record stay.') && !logsView.includes('confirm(`Remove ${menuGame.title} from the Journal?'));
check('removing a game from the Backlog uses the in-app confirmation and preserves its Library record',
  /title=\{`Remove \$\{\w+\.title\} from the Backlog\?`\}/.test(app) && app.includes('remain in your Library with its files, sessions and notes') && !app.includes('confirm(`Remove'));
check('a game page has one status control and no duplicate move actions',
  gameDetail.includes('value={game.status}') && !gameDetail.includes('Move to playing now') && !gameDetail.includes('Move to Backlog'));
const statistics = componentText('statistics', 'sessions', 'album', 'home');

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
