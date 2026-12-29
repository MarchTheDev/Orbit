/** Controller profiles: what each button does, and where. */
import { DEFAULT_PAD_MAP, EVERYWHERE, TV, assignButton, buttonFor, buttonPrint, commandLabel, gameScope, padMapFor, resetScope } from '../src/utils/padMap.ts';
import { padEdges } from '../src/utils/gamepad.ts';
import { checker } from './dom.mjs';

const { check, done } = checker();
const press = (index) => ({ buttons: Array.from({ length: 16 }, (_, at) => at === index), axes: [0, 0, 0, 0] });

check('nothing changed means the buttons Orbit comes with', JSON.stringify(padMapFor(undefined, [TV])) === JSON.stringify(DEFAULT_PAD_MAP));
const everywhere = assignButton(undefined, EVERYWHERE, 3, 'favorite');
check('a button takes its new job everywhere', padMapFor(everywhere, [TV])[3] === 'favorite' && padEdges(null, press(3), padMapFor(everywhere, [])).join() === 'favorite');
const inTv = assignButton(everywhere, TV, 3, 'details');
check('TV mode can differ', padMapFor(inTv, [TV])[3] === 'details' && padMapFor(inTv, [])[3] === 'favorite');
const forGame = assignButton(inTv, gameScope('g'), 9, null);
check('a game can turn a button off', padMapFor(forGame, [gameScope('g')])[9] === undefined && padEdges(null, press(9), padMapFor(forGame, [gameScope('g')])).length === 0);
check('and only for itself', padMapFor(forGame, [gameScope('other')])[9] === 'play');
check('giving a job back leaves nothing stored', JSON.stringify(assignButton(everywhere, EVERYWHERE, 3, 'details').maps[EVERYWHERE]) === '{}');
check('the last way to press or go back cannot be lost', assignButton(undefined, EVERYWHERE, 0, 'search') === null && assignButton(undefined, TV, 1, null) === null);
const moved = assignButton(undefined, TV, 7, 'activate');
check('it can move once another button has it', padMapFor(assignButton(moved, TV, 0, 'search'), [TV])[0] === 'search');
check('everywhere cannot break a profile that relies on it',
  assignButton(assignButton(assignButton(undefined, EVERYWHERE, 7, 'back'), TV, 7, 'search'), EVERYWHERE, 1, null) === null);
check('a place can be put back', padMapFor(resetScope(inTv, TV), [TV])[3] === 'favorite');
check('a job from a newer version does nothing', padMapFor({ maps: { [EVERYWHERE]: { 6: 'teleport' } } }, [])[6] === undefined);
check('the d-pad always moves', padEdges(null, press(12), {}).join() === 'up');
check('names follow the controller', buttonPrint(0, 'playstation') === '✕' && buttonPrint(0, 'nintendo') === 'B' && buttonFor('page-right', DEFAULT_PAD_MAP) === 5 && buttonFor('tv', DEFAULT_PAD_MAP) === null);
check('no job is called Nothing', commandLabel(undefined) === 'Nothing');
done();
