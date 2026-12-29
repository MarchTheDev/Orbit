import { appText, cssText, componentText } from './source.mjs';
import { readFileSync } from 'node:fs';
import { inLibraryShelf, libraryCount, onBacklogPage, onJournalPage } from '../src/utils/library.ts';

const dragHook = readFileSync(new URL('../src/hooks/useDragReorder.ts', import.meta.url), 'utf8');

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
const backlogView = readFileSync(new URL('../src/components/BacklogView.tsx', import.meta.url), 'utf8');
check('Backlog cards show a square drag handle and reserve its width in every lane', backlogView.includes('grid size-8 shrink-0 place-items-center rounded-lg border') && backlogView.includes('<GripVertical className="size-4" />'));
check('Backlog pointer reordering targets the card under the pointer in both grid directions', backlogView.includes('{ container: list, grid: true }') && dragHook.includes('cardAt(cards, x, y, heldId)') && dragHook.includes('setPointerCapture'));
check('Backlog covers fill the same thumbnail frame as the 1.2 layout', backlogView.includes('<Cover game={g} fit="cover"'));
check('removing a plan is quiet until it is pointed at, then turns rose', backlogView.includes('hover:border-rose-400/50 hover:text-rose-300'));
const logsView = readFileSync(new URL('../src/components/LogsView.tsx', import.meta.url), 'utf8');
const app = appText();
const gameDetail = componentText('game');
const gameEditor = readFileSync(new URL('../src/components/detail/GameEditDialog.tsx', import.meta.url), 'utf8');
check('removing a game from the Journal uses the in-app confirmation and preserves logs and sessions', logsView.includes('<ConfirmDialog') && logsView.includes('title={`Remove ${membershipTarget.title} from the Journal?`') && logsView.includes('Its logs, notes, sessions and Library record stay intact.') && !logsView.includes('confirm(`Remove ${menuGame.title} from the Journal?'));
check('removing a game from the Backlog uses the in-app confirmation and preserves its Library record',
  /title=\{`Remove \$\{\w+\.title\} from the Backlog\?`\}/.test(app) && app.includes('remain in your Library with its files, sessions and notes') && !app.includes('confirm(`Remove'));
check('a game page has one status control and no duplicate move actions',
  gameDetail.includes('value={game.status}') && !gameDetail.includes('Move to playing now') && !gameDetail.includes('Move to Backlog'));
check('the Remove from Backlog editor action uses destructive rose styling',
  gameEditor.includes('orbit-btn is-danger') &&
    cssText().includes('.orbit-btn.is-danger { border-color: #f8717150;'));
const statistics = componentText('activity');
check('Overview quick picks use the exact Backlog page membership rather than every Library game',
  statistics.includes('onBacklogPage(game, syncBacklog, backlogOn, backlogOff)') &&
    !/const pool = allGames\.filter\(\(game\) =>\s*game\.status === 'backlog'/.test(statistics));

globalThis.__orbitFailures = (globalThis.__orbitFailures ?? 0) + failures;
