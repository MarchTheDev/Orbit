import { FolderOpen, FolderPlus, Search, X } from 'lucide-react';
import type { Game } from '../../types';
import { revealInExplorer } from '../../services/native';
import { pickFolder } from '../../services/desktop';
import { folderOf } from '../../utils/paths';
import { fmtBytes } from '../../utils/format';

/** The folders Orbit may move games between. Each is only searched when asked. */
export function LibraryFolders({
  games,
  folders,
  sizes,
  onChange,
  onScan,
}: {
  games: Game[];
  folders: string[];
  sizes: Record<string, number>;
  onChange: (next: string[]) => void;
  onScan: (folder: string) => void;
}) {
  const add = async () => {
    const picked = await pickFolder('Choose a library folder');
    if (picked && !folders.some((folder) => folder.toLowerCase() === picked.toLowerCase())) onChange([...folders, picked]);
  };
  const held = (path: string) => games.filter((game) => game.installDir && folderOf(folders, game.installDir) === path).length;

  return (
    <section className="orbit-drive">
      <div className="orbit-section-head">
        <div>
          <h2 className="orbit-title-2">Library folders</h2>
          <p className="orbit-quiet">Orbit only moves games between the folders you list here.</p>
        </div>
        <button type="button" className="orbit-btn-solid" onClick={() => void add()}><FolderPlus /> Add a folder</button>
      </div>
      {folders.length > 0 && (
        <ul className="orbit-rows">
          {folders.map((path) => {
            const count = held(path);
            return (
              <li key={path}>
                <div className="orbit-rows-main">
                  <strong title={path}>{path}</strong>
                  <small>
                    {count} {count === 1 ? 'game' : 'games'}
                    {sizes[path] !== undefined && `, ${fmtBytes(sizes[path])}`}
                  </small>
                </div>
                <button type="button" className="orbit-btn-plain" onClick={() => onScan(path)}><Search /> Find games</button>
                <button type="button" className="orbit-iconbtn" title="Open the folder" aria-label={`Open ${path}`} onClick={() => void revealInExplorer(path)}><FolderOpen /></button>
                <button type="button" className="orbit-iconbtn" title="Take off this list. The files stay." aria-label={`Take ${path} off the list`} onClick={() => onChange(folders.filter((folder) => folder !== path))}><X /></button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
