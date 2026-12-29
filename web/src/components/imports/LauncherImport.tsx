import { useEffect, useMemo, useState } from 'react';
import type { Game, LauncherGame, OtherLauncher } from '../../types';
import { isNative, launcherGames } from '../../services/native';
import { fmtBytes } from '../../utils/format';
import { gameFromLauncher, normalizeInstallPath } from '../../utils/launcherGame';
import { DesktopOnly, ImportPath, ImportSheet, ImportTools } from './ImportSheet';
import { pathPromptFor } from '../../data/launchers';
import { CheckboxBox } from '../ui/Checkbox';
import { ArtworkThumb } from '../ui/ArtworkThumb';

interface Row extends LauncherGame {
  include: boolean;
}

/**
 * An explicit, local-only import from launchers other than Steam.
 *
 * The scan reads install manifests/registry records and does not sign in,
 * contact a launcher, change its data, or start anything. Only checked titles
 * are added, and they are saved as timer-only games so Orbit never guesses that
 * a game can safely bypass its launcher.
 */
export function LauncherImport({ existing, launcher, path, onPath, onAdd, onClose, fetchArtwork = true }: {
  existing: Game[];
  launcher?: OtherLauncher;
  /** Respect the player's metadata-fetch preference for title-matched art. */
  fetchArtwork?: boolean;
  /** A folder to search as well as the defaults, kept in settings. */
  path?: string;
  onPath: (path: string) => void;
  onAdd: (games: Game[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  // Only the launchers whose files live in a folder a player can move get one.
  const pathPrompt = launcher ? pathPromptFor(launcher) : undefined;

  const knownPaths = useMemo(
    () => new Set(existing.map((game) => normalizeInstallPath(game.installDir)).filter(Boolean)),
    [existing],
  );
  const knownTitles = useMemo(
    () => new Set(existing.map((game) => game.title.trim().toLocaleLowerCase())),
    [existing],
  );

  /** Whether an install is already in the library, and so listed but not tickable. */
  const isKnown = (game: Row) =>
    knownPaths.has(normalizeInstallPath(game.installDir)) ||
    knownTitles.has(game.name.trim().toLocaleLowerCase());

  const scan = async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await launcherGames(launcher, path);
      found.sort((a, b) => a.launcher.localeCompare(b.launcher) || a.name.localeCompare(b.name));
      setRows(found.map((game) => ({
        ...game,
        // Unticked, so opening the dialog never puts a whole library one click
        // away from being added. Selecting all of it is one click too.
        include: false,
      })));
      if (found.length === 0) {
        setError(launcher
          ? `Orbit found no games installed by ${launcher}.`
          : 'Orbit found no games installed by another launcher.');
      }
    } catch (reason) {
      setRows([]);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (isNative()) void scan();
    else setRows([]);
    // Opening this dialog is the user's explicit request to scan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = (rows ?? []).filter((game) => {
    const term = filter.trim().toLocaleLowerCase();
    return !term || `${game.name} ${game.launcher} ${game.installDir}`.toLocaleLowerCase().includes(term);
  });
  const groups = [...visible.reduce((byLauncher, game) => {
    const group = byLauncher.get(game.launcher) ?? [];
    group.push(game);
    byLauncher.set(game.launcher, group);
    return byLauncher;
  }, new Map<string, Row[]>())].sort(([a], [b]) => a.localeCompare(b));
  const selected = (rows ?? []).filter((game) => game.include);

  /** Every tickable install in the whole scan, and the ones on screen. */
  const tickable = (rows ?? []).filter((game) => !isKnown(game));
  const inView = visible.filter((game) => !isKnown(game));
  const allChosen = inView.length > 0 && inView.every((game) => game.include);

  /**
   * Tick or untick everything on screen at once, across every launcher shown.
   *
   * It follows the filter rather than the whole scan, because selecting a
   * hundred installs that a search was hiding is the accident to avoid. The
   * buttons on each launcher group still work one group at a time.
   */
  const toggleAll = () => {
    const paths = new Set(inView.map((game) => normalizeInstallPath(game.installDir)));
    setRows((current) => (current ?? []).map((game) =>
      paths.has(normalizeInstallPath(game.installDir))
        ? { ...game, include: !allChosen }
        : game,
    ));
  };

  const toggleLauncher = (launcher: string, group: Row[]) => {
    const importable = group.filter((game) => !isKnown(game));
    const allSelected = importable.length > 0 && importable.every((game) => game.include);
    const paths = new Set(importable.map((game) => normalizeInstallPath(game.installDir)));
    setRows((current) => (current ?? []).map((game) =>
      game.launcher === launcher && paths.has(normalizeInstallPath(game.installDir))
        ? { ...game, include: !allSelected }
        : game,
    ));
  };

  const toggle = (installDir: string) => {
    setRows((current) => (current ?? []).map((game) => (
      normalizeInstallPath(game.installDir) === normalizeInstallPath(installDir)
        ? { ...game, include: !game.include }
        : game
    )));
  };

  const addSelected = () => {
    if (selected.length === 0) return;
    setSaving(true);
    try {
      const games: Game[] = selected.map(gameFromLauncher);
      onAdd(games);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ImportSheet
      title={launcher ? `Games from ${launcher}` : 'Games from other launchers'}
      subtitle="Orbit only reads the list of installed games. Tick the ones you want."
      chosen={selected.length}
      total={tickable.length}
      size={fmtBytes(selected.reduce((sum, game) => sum + game.sizeBytes, 0))}
      saving={saving}
      onAdd={addSelected}
      onClose={onClose}
    >
      <DesktopOnly />
      <ImportTools filter={filter} onFilter={setFilter} inView={inView.length} allChosen={allChosen} onToggleAll={toggleAll} busy={busy} onScan={() => void scan()} />
      {error && <p className="orbit-setnote">{error}</p>}
      {groups.map(([name, games]) => {
        const free = games.filter((game) => !isKnown(game));
        const all = free.length > 0 && free.every((game) => game.include);
        return (
          <section key={name}>
            {groups.length > 1 && (
              <div className="orbit-section-head">
                <h2>{name}</h2>
                <button type="button" className="orbit-btn-plain" onClick={() => toggleLauncher(name, games)} disabled={free.length === 0}>
                  {all ? 'Select none' : 'Select all'}
                </button>
              </div>
            )}
            <ul>
              {games.map((game) => {
                const known = isKnown(game);
                return (
                  <li key={normalizeInstallPath(game.installDir)} className="orbit-importrow" data-known={known || undefined}>
                    <CheckboxBox checked={game.include} onChange={() => toggle(game.installDir)} disabled={known} title={known ? 'Already in the library' : `Add ${game.name}`} />
                    <ArtworkThumb title={game.name} lookup={fetchArtwork} />
                    <div className="orbit-importrow-copy">
                      <b>{game.name}</b>
                      <em>{known ? 'Already in the library' : game.installDir}</em>
                    </div>
                    {game.sizeBytes > 0 && <span className="orbit-importrow-meta">{fmtBytes(game.sizeBytes)}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {(rows?.length ?? 0) > 0 && visible.length === 0 && <p className="orbit-setnote">No game here has that name.</p>}
      {pathPrompt && <ImportPath label={`Where ${launcher} keeps its games`} prompt={pathPrompt} value={path} onChange={onPath} />}
    </ImportSheet>
  );
}
