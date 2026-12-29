import { useEffect, useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type { Game, Settings } from '../../types';
import { inLibraryShelf } from '../../utils/library';
import {
  EVERYWHERE, PAD_COMMANDS, TV, assignButton, baseOf, buttonTitle, commandLabel, gameScope, padMapFor, resetScope, scopeGame,
  type PadCommand, type PadNames,
} from '../../utils/padMap';
import { say } from '../../utils/toast';
import { GamePicker } from '../ui/GamePicker';
import { PageHead } from '../ui/Page';
import { Select } from '../ui/Select';
import { PadDrawing } from './PadDrawing';

const NAMES: { value: PadNames; label: string }[] = [
  { value: 'xbox', label: 'Xbox buttons' },
  { value: 'playstation', label: 'PlayStation buttons' },
  { value: 'nintendo', label: 'Nintendo buttons' },
];

/** The buttons down right now, so a controller can be tried on this page. */
function useHeldButtons(): number[] {
  const [held, setHeld] = useState<number[]>([]);
  useEffect(() => {
    const onButtons = (event: Event) => setHeld((event as CustomEvent<number[]>).detail);
    window.addEventListener('orbit-pad-buttons', onButtons);
    return () => window.removeEventListener('orbit-pad-buttons', onButtons);
  }, []);
  return held;
}

/** What a controller's buttons do in Orbit: everywhere, in TV mode, or for one game. */
export function Controllers({
  games,
  controller,
  onChange,
  scope,
  onScope,
}: {
  games: Game[];
  controller: Settings['controller'];
  onChange: (next: Settings['controller']) => void;
  scope: string;
  onScope: (scope: string) => void;
}) {
  const [button, setButton] = useState(0);
  const [picking, setPicking] = useState(false);
  const held = useHeldButtons();
  const names = controller?.names ?? 'xbox';
  const game = games.find((item) => item.id === scopeGame(scope));
  const map = padMapFor(controller, scope === EVERYWHERE ? [] : [scope]);
  const changed = Object.keys(controller?.maps?.[scope] ?? {}).length;

  const scopes = useMemo(() => {
    const own = games.filter((item) => controller?.maps?.[gameScope(item.id)] || item.id === scopeGame(scope));
    return [
      { value: EVERYWHERE, label: 'Everywhere' },
      { value: TV, label: 'TV mode' },
      ...own.map((item) => ({ value: gameScope(item.id), label: item.title })),
    ];
  }, [games, controller, scope]);

  const give = (command: PadCommand | null) => {
    const next = assignButton(controller, scope, button, command);
    if (next) onChange(next);
    else say('One button has to press things and one has to go back. Give that job to another button first.', 'error');
  };
  const inherited = commandLabel(baseOf(controller, scope)[button]);
  const where = game ? `While ${game.title} is open or running` : scope === TV ? 'Only in TV mode' : 'In every part of Orbit';

  return (
    <div className="orbit-page">
      <PageHead title="Controllers" meta="What the buttons do inside Orbit. Your games and drivers are left alone.">
        <Select value={names} options={NAMES} className="orbit-toolselect" menuClassName="w-56" ariaLabel="Names on the buttons" onChange={(value) => onChange({ ...controller, names: value })} />
      </PageHead>
      <div className="orbit-scopes" role="group" aria-label="Profiles">
        {scopes.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={value === scope} onClick={() => onScope(value)}>{label}</button>
        ))}
        <button type="button" className="orbit-btn-plain" onClick={() => setPicking(true)}><Plus /> Add a game</button>
      </div>
      <div className="orbit-controllers">
        <div>
          <PadDrawing map={map} names={names} chosen={button} held={held} onChoose={setButton} />
          <p className="orbit-quiet">The d-pad and the left stick move, and the right stick scrolls. Press a button on your controller to see it light up here.</p>
        </div>
        <section>
          <div className="orbit-section-head">
            <div>
              <h2>{buttonTitle(button, names)}</h2>
              <p className="orbit-quiet">{where}</p>
            </div>
          </div>
          <div className="orbit-jobs" role="radiogroup" aria-label={`What ${buttonTitle(button, names)} does`}>
            {[...PAD_COMMANDS, { command: null, label: 'Nothing' }].map(({ command, label }) => {
              const on = (map[button] ?? null) === command;
              return (
                <button key={label} type="button" role="radio" aria-checked={on} onClick={() => give(command)}>
                  {label}
                  {!on && label === inherited && <small>{scope === EVERYWHERE ? 'Default' : 'As everywhere'}</small>}
                  {on && <Check aria-hidden />}
                </button>
              );
            })}
          </div>
          {changed > 0 && (
            <button
              type="button"
              className="orbit-btn-plain"
              onClick={() => {
                onChange(resetScope(controller, scope));
                if (game) onScope(EVERYWHERE);
              }}
            >
              {scope === EVERYWHERE ? 'Put every button back' : 'Use the same buttons as everywhere'}
            </button>
          )}
        </section>
      </div>
      {picking && (
        <GamePicker
          title="Buttons for which game?"
          subtitle="They work while its page is open and while it runs. Everywhere else stays as it is."
          action="Choose"
          games={games.filter((item) => inLibraryShelf(item) && !controller?.maps?.[gameScope(item.id)])}
          onPick={(id) => {
            onScope(gameScope(id));
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
