import type { Game } from '../../types';
import { isNative, revealInExplorer } from '../../services/native';
import { pickFolder } from '../../services/desktop';
import type { SaveBackups } from '../../hooks/useSaveBackups';
import { datedCopies } from '../../utils/saveList';
import { Modal } from '../ui/Modal';

/** One game's save folder and the copies made of it. */
export function SaveDialog({ game, saves, onRestore, onClose }: { game: Game; saves: SaveBackups; onRestore: () => void; onClose: () => void }) {
  const dir = saves.dirs[game.id] ?? '';
  const copies = datedCopies(saves.copies[game.id] ?? []);
  const native = isNative();
  return (
    <Modal title={game.title} subtitle="Save folder and copies" size="md" onClose={onClose}>
      <label className="orbit-field">
        <span>Save folder</span>
        <div className="flex gap-2">
          <input
            className="orbit-input flex-1"
            value={dir}
            spellCheck={false}
            placeholder={saves.searching(game.id) ? 'Looking for it' : 'The folder this game writes its saves into'}
            onChange={(event) => saves.setDir(game.id, event.target.value)}
          />
          {native && (
            <button type="button" className="orbit-btn-solid" onClick={() => void pickFolder('Where does this game keep its saves?').then((path) => path && saves.setDir(game.id, path))}>Choose</button>
          )}
        </div>
      </label>
      <div className="mt-2 flex gap-2">
        <button type="button" className="orbit-btn-plain" disabled={!native || saves.busy !== null} onClick={() => void saves.find(game)}>Look for it</button>
        <button type="button" className="orbit-btn-plain" disabled={!dir} onClick={() => void revealInExplorer(dir)}>Open the folder</button>
      </div>
      <h3 className="orbit-title-2 mt-6 mb-2">Copies on this PC</h3>
      {copies.length === 0 ? (
        <p className="orbit-setnote">None yet.</p>
      ) : (
        <ul className="orbit-rows max-h-72 overflow-y-auto">
          {copies.map((copy, index) => (
            <li key={copy.path}>
              <div className="orbit-rows-main"><div><strong>{copy.when}</strong></div></div>
              <button type="button" className="orbit-btn-plain" onClick={() => void revealInExplorer(copy.path)}>Open</button>
              {index === 0 && <button type="button" className="orbit-btn-solid" disabled={saves.busy !== null} onClick={onRestore}>Restore</button>}
            </li>
          ))}
        </ul>
      )}
      {saves.problem && <p role="alert" className="orbit-setproblem">{saves.problem}</p>}
    </Modal>
  );
}
