import { useEffect, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { RomSystem } from '../../data/romSystems';
import { pickAnyFile } from '../../services/desktop';
import { here, installedEmulators, setEmulator } from '../../services/romLibrary';
import { defaultArgs, emulatorChoices, type Emulator, type EmulatorChoice } from '../../utils/roms';
import { Modal } from '../ui/Modal';

/** Which program a system's games open with. */
export function EmulatorDialog({ system, current, onClose }: { system: RomSystem; current?: Emulator; onClose: () => void }) {
  const [draft, setDraft] = useState<Emulator>(current ?? { program: '', args: '' });
  const [choices, setChoices] = useState<EmulatorChoice[] | null>(null);

  useEffect(() => {
    let alive = true;
    void installedEmulators(true).then((found) => alive && setChoices(emulatorChoices(system, found, here())));
    return () => {
      alive = false;
    };
  }, [system]);

  const pick = async () => {
    const program = await pickAnyFile(`Choose an emulator for ${system.name}`, draft.program || undefined);
    if (program) setDraft({ program, args: defaultArgs(program) });
  };

  return (
    <Modal
      title={`Emulator for ${system.name}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="orbit-btn-plain" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="orbit-btn-solid"
            disabled={!draft.program.trim()}
            onClick={() => {
              void setEmulator(system.id, { program: draft.program.trim(), args: draft.args.trim() });
              onClose();
            }}
          >
            Use this emulator
          </button>
        </>
      }
    >
      <div className="orbit-emulator">
        {choices === null && <p className="orbit-quiet">Looking for emulators on this PC</p>}
        {choices?.length === 0 && <p className="orbit-quiet">Orbit found none for {system.name} in the usual places. Pick the program yourself.</p>}
        {!!choices?.length && (
          <div role="radiogroup" aria-label="Emulators on this PC">
            {choices.map((choice) => {
              const on = choice.program === draft.program && choice.args === draft.args;
              return (
                <button key={choice.name} type="button" role="radio" aria-checked={on} className="orbit-choice" onClick={() => setDraft({ program: choice.program, args: choice.args })}>
                  <strong>{choice.name}</strong>
                  <small>{choice.program}</small>
                </button>
              );
            })}
          </div>
        )}
        <label className="orbit-field">
          <span>Program</span>
          <span className="orbit-emulator-program">
            <input className="orbit-input" value={draft.program} spellCheck={false} onChange={(event) => setDraft({ ...draft, program: event.target.value })} />
            <button type="button" className="orbit-iconbtn" aria-label="Choose the program" title="Choose the program" onClick={() => void pick()}><FolderOpen /></button>
          </span>
        </label>
        <label className="orbit-field">
          <span>Options</span>
          <input className="orbit-input" value={draft.args} spellCheck={false} placeholder={'"{rom}"'} onChange={(event) => setDraft({ ...draft, args: event.target.value })} />
          <small>{'{rom}'} is the game file, {'{folder}'} its folder and {'{name}'} its name.</small>
        </label>
      </div>
    </Modal>
  );
}
