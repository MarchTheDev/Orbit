import { FolderPlus, X } from 'lucide-react';
import { ROM_SYSTEMS } from '../../data/romSystems';
import { pickFolder } from '../../services/desktop';
import { removeRomFolder } from '../../services/romLibrary';
import type { RomFolder } from '../../utils/roms';
import { Select } from '../ui/Select';

const SYSTEMS = [{ value: '', label: 'Any system' }, ...ROM_SYSTEMS.map(({ id, name }) => ({ value: id, label: name }))];

/** The folders ROMs are looked for in, and what each one holds. */
export function RomFolders({ folders, busy, onScan }: { folders: RomFolder[]; busy: boolean; onScan: (folders: RomFolder[]) => void }) {
  const add = async () => {
    const path = await pickFolder('Choose a folder with ROMs');
    if (path && !folders.some((folder) => folder.path === path)) onScan([...folders, { path, system: null }]);
  };
  return (
    <section className="orbit-drive">
      <div className="orbit-section-head">
        <div>
          <h2 className="orbit-title-2">ROM folders</h2>
          <p className="orbit-quiet">Orbit looks through these only when you ask it to.</p>
        </div>
        <button type="button" className="orbit-btn-solid" disabled={busy} onClick={() => void add()}><FolderPlus /> Add a folder</button>
      </div>
      {folders.length > 0 && (
        <ul className="orbit-rows">
          {folders.map((folder) => (
            <li key={folder.path}>
              <div className="orbit-rows-main"><strong title={folder.path}>{folder.path}</strong></div>
              <Select
                value={folder.system ?? ''}
                options={SYSTEMS}
                className="orbit-toolselect"
                menuClassName="w-56"
                ariaLabel={`What is in ${folder.path}`}
                onChange={(system) => onScan(folders.map((item) => (item === folder ? { ...item, system: system || null } : item)))}
              />
              <button type="button" className="orbit-iconbtn" title="Take off this list. The files stay." aria-label={`Take ${folder.path} off the list`} onClick={() => void removeRomFolder(folder.path)}><X /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
