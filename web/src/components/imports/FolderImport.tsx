import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { FolderProgram, Game } from '../../types';
import { findCover, folderPrograms, knownExePaths } from '../../services/native';
import { pickAnyFile, pickFile, pickFolder } from '../../services/desktop';
import { fetchMetadata as fetchGameMetadata } from '../../services/metadata';
import { fetchHltb } from '../../services/hltb';
import { fmtBytes, hashHue, uid } from '../../utils/format';
import { desktopOs, launchForAddedProgram } from '../../utils/platform';
import { driveScanDepth } from '../../utils/driveScan';
import { gameFolderFromScan, gameTitleFromPath, gameTitleFromScannedProgram } from '../../utils/gameTitle';
import { Select } from '../ui/Select';
import { ImportSheet } from './ImportSheet';
import { CheckboxBox } from '../ui/Checkbox';
import { ArtworkThumb } from '../ui/ArtworkThumb';

/** One game Orbit found, with every program it could be started from. */
interface Candidate {
  key: string;
  title: string;
  installDir: string;
  drive: string;
  sizeBytes: number;
  coverPath: string | null;
  programs: FolderProgram[];
  /** The program currently chosen, as a path. */
  exePath: string;
  include: boolean;
}

/**
 * Bring a folder of games into the library.
 *
 * A game folder usually holds several programs, and the one to run is not
 * always the biggest: a launcher, a crash reporter, a settings tool and the game
 * itself sit together, and the real one may be one or two folders down. So the
 * scan goes deeper, groups what it finds by folder, and every group offers its
 * programs to choose from before anything is added.
 */
export function FolderImport({
  existing,
  initialFolder,
  fetchMetadata,
  onAdd,
  onUpdate,
  onClose,
}: {
  existing: Game[];
  /** A folder chosen elsewhere, such as on the Storage page. */
  initialFolder: string | null;
  fetchMetadata: boolean;
  onAdd: (games: Game[]) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState<string | null>(initialFolder);
  const [rows, setRows] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** The folder last scanned, so the same one is not scanned twice in a row. */
  const scanned = useRef<string | null>(null);

  const inspect = useCallback(
    async (path: string, force = false) => {
      // A scan is expensive enough that the same folder must never be walked
      // twice at once. StrictMode runs effects twice on mount, which would
      // otherwise scan whatever Storage handed over twice.
      if (!force && scanned.current === path) return;
      scanned.current = path;
      setBusy(true);
      setFolder(path);
      try {
        const [programs, known] = await Promise.all([folderPrograms(path, driveScanDepth(path)), knownExePaths()]);
        const already = new Set(known.map((p) => p.toLowerCase()));
        const chosen = new Set(existing.map((g) => g.exePath?.toLowerCase() ?? ''));

        // Group candidates under their likely install folder. The scan helper
        // understands drive roots and common Steam/Epic/GOG library containers,
        // then folds nested `bin\\x64\\game.exe` paths into the actual game.
        const groups = new Map<string, FolderProgram[]>();
        for (const program of programs) {
          if (already.has(program.exePath.toLowerCase()) || chosen.has(program.exePath.toLowerCase())) continue;
          const folder = gameFolderFromScan(program.exePath, path);
          groups.set(folder, [...(groups.get(folder) ?? []), program]);
        }

        const next: Candidate[] = [];
        for (const [dir, list] of groups) {
          // Shallowest first: the program next to the game's own folder is the
          // likely one, and the ones buried deeper are the alternatives.
          const ordered = [...list].sort(
            (a, b) => depthOf(a.exePath, dir) - depthOf(b.exePath, dir) || b.sizeBytes - a.sizeBytes,
          );
          const top = ordered[0];
          // A drive scan can yield hundreds of candidates. Avoid a native
          // command per row here; the scanner already returns bounded sizes in
          // one background walk, and catalogue art can load lazily.
          next.push({
            key: dir,
            title: ordered.map((program) => gameTitleFromScannedProgram(program.exePath, dir)).find((title) => title && title !== gameTitleFromPath(dir)) || gameTitleFromPath(dir) || 'Untitled',
            installDir: dir,
            drive: /^[a-z]:/i.exec(dir)?.[0].toUpperCase() ?? '',
            sizeBytes: top.folderBytes || top.sizeBytes || 0,
            coverPath: null,
            programs: ordered,
            exePath: top.exePath,
            // A path scan can return helper programs as well as games. Nothing
            // is selected until the player reviews the candidates and chooses.
            include: false,
          });
        }

        next.sort((a, b) => b.sizeBytes - a.sizeBytes);
        setRows(next);
      } finally {
        setBusy(false);
      }
    },
    [existing],
  );

  // The Storage page hands a folder over, so scanning starts by itself.
  useEffect(() => {
    if (initialFolder) void inspect(initialFolder);
  }, [initialFolder, inspect]);

  const browse = async () => {
    const picked = await pickFolder('Choose a folder of games to import');
    if (picked) await inspect(picked, true);
  };

  /** Swap one candidate's program for another file the player picks. */
  const changeProgram = async (key: string, current: string) => {
    const picked = desktopOs() === 'linux'
      ? await pickAnyFile('Choose the program to run', current || undefined)
      : await pickFile('Choose the program to run', ['exe', 'bat', 'cmd'], current || undefined);
    if (!picked) return;
    setScanning(true);
    try {
      const coverPath = await findCover(picked).catch(() => null);
      setRows((cur) =>
        cur.map((r) =>
          r.key === key
            ? { ...r, exePath: picked, coverPath: coverPath ?? r.coverPath }
            : r,
        ),
      );
    } finally {
      setScanning(false);
    }
  };

  const importAll = async () => {
    const included = rows.filter((r) => r.include && r.exePath);
    if (included.length === 0) return;
    setSaving(true);
    try {
      const games: Game[] = included.map((c) => ({
        id: uid(),
        title: c.title,
        launch: launchForAddedProgram(c.exePath, c.installDir),
        exePath: c.exePath,
        installDir: c.installDir,
        drive: c.drive,
        sizeBytes: c.sizeBytes,
        sizeGb: Math.round((c.sizeBytes / 1e9) * 10) / 10,
        status: 'backlog',
        favorite: false,
        manualPlaySecs: 0,
        playSecs: 0,
        lastPlayed: null,
        addedAt: new Date().toISOString(),
        notes: '',
        hue: hashHue(c.title),
        coverPath: c.coverPath,
        sessionCount: 0,
        longestSecs: 0,
        running: false,
        companions: [],
      }));
      onAdd(games);
      // The import is complete. Close now; catalogue lookups are background
      // enrichment and must not keep the modal (or the Add tab) open.
      onClose();

      // Artwork and completion times are a bonus, fetched independently after
      // the games have been saved. A better store title also replaces a noisy
      // folder-derived guess such as a repack suffix.
      if (fetchMetadata) {
        void Promise.all(
          games.map(async (g) => {
            const [meta, hltb] = await Promise.allSettled([
              fetchGameMetadata(g.title),
              fetchHltb(g.title),
            ]);
            onUpdate(g.id, {
              ...(meta.status === 'fulfilled' ? { meta: meta.value, title: meta.value.name || g.title } : {}),
              ...(hltb.status === 'fulfilled' ? { hltb: hltb.value } : {}),
            });
          }),
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: string) =>
    setRows((current) => current.map((r) => (r.key === key ? { ...r, include: !r.include } : r)));
  const allSelected = rows.length > 0 && rows.every((row) => row.include);
  const toggleAll = () => setRows((current) => current.map((row) => ({ ...row, include: !allSelected })));

  const included = rows.filter((r) => r.include && r.exePath);
  const total = useMemo(() => included.reduce((s, r) => s + r.sizeBytes, 0), [included]);

  const patch = (key: string, change: Partial<Candidate>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const inside = (path: string, row: Candidate) => path.replace(row.installDir, '').replace(/^[\\/]+/, '');

  return (
    <ImportSheet
      title="Find games in a folder"
      subtitle="Orbit only reads the folder. Tick the games you want, and check that each one starts the right program."
      chosen={included.length}
      total={rows.length}
      size={fmtBytes(total)}
      saving={saving}
      onAdd={() => void importAll()}
      onClose={onClose}
    >
      <div className="orbit-inline">
        <input className="orbit-input" value={folder ?? ''} placeholder="No folder chosen" aria-label="Folder" readOnly />
        <button type="button" className="orbit-btn-solid" onClick={() => void browse()}>Browse</button>
        {folder && (
          <button type="button" className="orbit-btn-plain" onClick={() => void inspect(folder, true)} disabled={busy}>
            {busy ? 'Looking' : 'Look again'}
          </button>
        )}
        <button type="button" className="orbit-btn-plain" onClick={toggleAll} disabled={rows.length === 0 || busy}>
          {allSelected ? 'Select none' : 'Select all'}
        </button>
      </div>

      {busy && <p className="orbit-setnote">Looking for games. A whole drive takes longer than one folder.</p>}
      {!busy && folder && rows.length === 0 && (
        <p className="orbit-setnote">Nothing in there looks like a game. Installers and system folders are skipped.</p>
      )}

      {rows.length > 0 && (
        <ul>
          {rows.map((row) => (
            <li key={row.key} className="orbit-importrow is-program">
              <CheckboxBox checked={row.include} onChange={() => toggle(row.key)} title={row.title} />
              <ArtworkThumb title={row.title} lookup={fetchMetadata} />
              <div className="orbit-importrow-copy">
                <input className="orbit-importrow-name" value={row.title} onChange={(event) => patch(row.key, { title: event.target.value })} aria-label="Name" />
                <em title={row.installDir}>{row.installDir}</em>
              </div>
              <div className="orbit-importrow-program">
                {row.programs.length > 1 ? (
                  <Select
                    value={row.exePath}
                    onChange={(exePath) => patch(row.key, { exePath })}
                    ariaLabel={`Program that starts ${row.title}`}
                    options={[
                      ...row.programs.map((program) => ({ value: program.exePath, label: inside(program.exePath, row) })),
                      ...(row.programs.some((program) => program.exePath === row.exePath) ? [] : [{ value: row.exePath, label: row.exePath }]),
                    ]}
                  />
                ) : (
                  <em title={row.exePath}>{inside(row.exePath, row)}</em>
                )}
              </div>
              <button type="button" className="orbit-iconbtn" onClick={() => void changeProgram(row.key, row.exePath)} disabled={scanning} aria-label={`Choose another program for ${row.title}`} title="Choose another program">
                <FolderOpen className="size-4" strokeWidth={1.5} />
              </button>
              <span className="orbit-importrow-meta">{fmtBytes(row.sizeBytes)}</span>
            </li>
          ))}
        </ul>
      )}
    </ImportSheet>
  );
}

/** How far below a game folder a program sits, for ordering the choices. */
function depthOf(exePath: string, gameFolder: string): number {
  const relative = exePath.toLowerCase().startsWith(gameFolder.toLowerCase())
    ? exePath.slice(gameFolder.length)
    : exePath;
  return relative.split(/[\\/]+/).filter(Boolean).length;
}
