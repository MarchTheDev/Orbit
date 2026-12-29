import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { STATUS_OPTIONS } from '../../data/status';
import type { Game, GameSuggestion, LaunchTarget, MetaData } from '../../types';
import { exeInfo, findArtworkChoices, folderPrograms, isNative } from '../../services/native';
import { fetchMetadata, searchGames } from '../../services/metadata';
import { fileSrc, pickAnyFile, pickFile } from '../../services/desktop';
import { fmtBytes, hashHue, uid } from '../../utils/format';
import { desktopOs, launchForAddedProgram } from '../../utils/platform';
import { gameFolderFromExecutable, gameTitleFromExecutable, gameTitleFromPath } from '../../utils/gameTitle';
import type { FolderProgram } from '../../types';
import { Modal } from '../ui/Modal';
import { CheckboxInline } from '../ui/Checkbox';
import { Select } from '../ui/Select';
import { PortraitBrowser } from '../ui/PortraitBrowser';

/** What the player has told us so far. */
interface Draft {
  title: string;
  exePath: string;
  installDir: string;
  drive: string;
  sizeGb: number;
  status: Game['status'];
  favorite: boolean;
  notes: string;
  coverPath: string | null;
}

/** The catalogue details Orbit found, editable before the game is saved. */
interface DetailsDraft {
  developer: string;
  releaseYear: string;
  rating: string;
  genres: string;
  summary: string;
  coverUrl: string;
  backgroundUrl: string;
}

const EMPTY_DETAILS: DetailsDraft = {
  developer: '',
  releaseYear: '',
  rating: '',
  genres: '',
  summary: '',
  coverUrl: '',
  backgroundUrl: '',
};

function detailsFromMeta(meta: MetaData | null): DetailsDraft {
  return {
    developer: meta?.developer ?? '',
    releaseYear: meta?.releaseYear ? String(meta.releaseYear) : '',
    rating: meta?.rating !== null && meta?.rating !== undefined ? String(meta.rating) : '',
    genres: (meta?.genres ?? []).join(', '),
    summary: meta?.summary ?? '',
    coverUrl: meta?.coverUrl ?? '',
    backgroundUrl: meta?.backgroundUrl ?? '',
  };
}

/**
 * Add a game, however the player has it.
 *
 * Three ways in, because people keep games in different places:
 * - drop the `.exe` (or the game's folder) on the window
 * - Browse for the `.exe`, which finds the folder around it by itself
 * - Browse for a folder (or type a path, which is all a browser preview can do)
 *
 * Whatever the door, the dialog shows what Orbit found before anything is
 * saved: the title a store gives the game rather than the one its file name
 * happens to have, its author and year, and the cover it would wear. A dropped
 * `Hades.exe` inside a folder called `Hades v1.382` becomes Hades, and the
 * player can see that happen rather than find out afterwards.
 *
 * Whole libraries are brought in from the Launchers page.
 */
export function AddGameModal({
  onClose,
  onAdd,
  onOpenLaunchers,
  initialPaths,
}: {
  onClose: () => void;
  onAdd: (g: Game, fetchMeta: boolean) => void;
  /** Goes to the page that brings in whole libraries. */
  onOpenLaunchers: () => void;
  /** Programs dropped on the window before the dialog was opened. */
  initialPaths?: string[] | null;
}) {
  const native = isNative();
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(false);
  const [looked, setLooked] = useState(false);
  const [matches, setMatches] = useState<GameSuggestion[]>([]);
  const [match, setMatch] = useState<GameSuggestion | null>(null);
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [details, setDetails] = useState<DetailsDraft>(EMPTY_DETAILS);
  const [detailsEdited, setDetailsEdited] = useState(false);
  const [coverUrlEdited, setCoverUrlEdited] = useState(false);
  const [coverAppId, setCoverAppId] = useState<number | null>(null);
  const [fetchMeta, setFetchMeta] = useState(true);
  const [dropped, setDropped] = useState<string[]>([]);
  const [programs, setPrograms] = useState<FolderProgram[]>([]);
  const [d, setD] = useState<Draft>(() => blank());
  /** The draft as it stands right now, for a handler that finishes later. */
  const draft = useRef(d);
  draft.current = d;
  /** Manual titles take precedence over a guess made from a program path. */
  const titleWasEdited = useRef(false);
  /** Ignore a slower lookup if the title or executable has since changed. */
  const lookupSequence = useRef(0);

  const set = useCallback(<K extends keyof Draft>(key: K, value: Draft[K]) => {
    setD((current) => ({ ...current, [key]: value }));
  }, []);

  const editDetails = useCallback(<K extends keyof DetailsDraft,>(key: K, value: DetailsDraft[K]) => {
    setDetails((current) => ({ ...current, [key]: value }));
    setDetailsEdited(true);
    if (key === 'coverUrl') setCoverUrlEdited(true);
  }, []);

  const editTitle = (value: string) => {
    titleWasEdited.current = true;
    lookupSequence.current += 1;
    setLooking(false);
    // Preserve the suggested catalogue details while the player corrects the
    // display title. They can explicitly search again if they mean another game.
    set('title', value);
  };

  /**
   * Ask the catalogue what this title is, then let the player review its answer.
   *
   * The best match is suggested, not treated as certain: alternatives stay
   * visible, and the title and details can all be corrected before saving.
   */
  const lookUp = useCallback(async (title: string): Promise<void> => {
    const wanted = title.trim();
    if (wanted.length < 2) return;
    const request = ++lookupSequence.current;
    setLooking(true);
    setLooked(true);
    setMatches([]);
    setMatch(null);
    setMeta(null);
    setDetails(EMPTY_DETAILS);
    setDetailsEdited(false);
    setCoverUrlEdited(false);
    try {
      const found = await searchGames(wanted);
      if (request !== lookupSequence.current) return;
      setMatches(found);
      const best = found[0] ?? null;
      setMatch(best);
      if (best && !titleWasEdited.current) setD((current) => ({ ...current, title: best.name }));
      if (!best && !titleWasEdited.current) {
        setD((current) => ({ ...current, title: current.title || wanted }));
      }
      const nextMeta = best ? await fetchMetadata(best.name, best.appId).catch(() => null) : null;
      if (request !== lookupSequence.current) return;
      setMeta(nextMeta);
      setDetails(detailsFromMeta(nextMeta));
    } catch {
      if (request !== lookupSequence.current) return;
      setMatches([]);
      setMatch(null);
      setMeta(null);
      setDetails(EMPTY_DETAILS);
      setDetailsEdited(false);
      setCoverUrlEdited(false);
      if (!titleWasEdited.current) setD((current) => ({ ...current, title: current.title || wanted }));
    } finally {
      if (request === lookupSequence.current) setLooking(false);
    }
  }, []);

  /** Take one of the catalogue's answers as the game. */
  const takeMatch = useCallback(async (choice: GameSuggestion) => {
    const request = ++lookupSequence.current;
    titleWasEdited.current = false;
    setMatch(choice);
    setD((current) => ({ ...current, title: choice.name }));
    setLooking(true);
    setMeta(null);
    setDetails(EMPTY_DETAILS);
    setDetailsEdited(false);
    setCoverUrlEdited(false);
    try {
      const nextMeta = await fetchMetadata(choice.name, choice.appId).catch(() => null);
      if (request !== lookupSequence.current) return;
      setMeta(nextMeta);
      setDetails(detailsFromMeta(nextMeta));
    } finally {
      if (request === lookupSequence.current) setLooking(false);
    }
  }, []);

  /**
   * Read a program's path, but use its game folder - not its .exe filename - as the
   * title guess. A previous store match is discarded when a different program
   * is chosen, so its cover or app id cannot leak into the next game.
   */
  const takeExe = useCallback(async (exe: string): Promise<string> => {
    const info = await describeExe(exe);
    const manuallyNamed = titleWasEdited.current && draft.current.title.trim();
    const wanted = manuallyNamed ? draft.current.title.trim() : gameTitleFromExecutable(exe) || info.title || '';
    lookupSequence.current += 1;
    setLooking(false);
    setMatch(null);
    setMatches([]);
    setMeta(null);
    setDetails(EMPTY_DETAILS);
    setDetailsEdited(false);
    setCoverUrlEdited(false);
    setD((current) => ({ ...current, sizeGb: 0, ...info, title: manuallyNamed ? current.title : wanted }));
    return wanted;
  }, []);

  /**
   * Fill the form from what was dropped.
   *
   * A program is used as it is. A folder is looked through first, because
   * dropping a game folder is the more natural thing to do and there is no
   * program to find in the drag itself. When a folder holds several, they are
   * all offered and the biggest leads, so a wrong guess is visible and easy to
   * change.
   */
  const takePaths = useCallback(
    async (paths: string[]): Promise<boolean> => {
      const exe = paths.find((p) => /\.(exe|bat|cmd)$/i.test(p));
      if (exe) {
        setPrograms([]);
        // Start from the containing game folder. A launcher or packaged build
        // often gives the executable a name that is not the game's title.
        void lookUp(await takeExe(exe));
        return true;
      }
      const folder = paths.find((p) => !/\.[a-z0-9]{1,4}$/i.test(p));
      if (!folder) return false;
      const found = await folderPrograms(folder, 2).catch(() => []);
      const best = [...found].sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
      if (!best) {
        // A folder with nothing to run is still worth adding as a timer: the
        // folder says where it lives and the store says what it is.
        setD((current) => ({ ...current, exePath: '', sizeGb: 0, installDir: folder, drive: driveOf(folder) }));
        void lookUp(gameTitleFromPath(folder));
        return true;
      }
      setPrograms(found.slice(0, 8));
      void lookUp(await takeExe(best.exePath));
      return true;
    },
    [lookUp, takeExe],
  );

  // The window watches for drops and hands them over as `initialPaths`, whether
  // the dialog was just opened or was already up. Listening here as well would
  // measure the same program twice.
  useEffect(() => {
    if (!initialPaths || initialPaths.length === 0) return;
    setDropped(initialPaths);
    void takePaths(initialPaths).then((took) => {
      // Nothing in the drop to read at all: the store is still worth asking
      // about the name, because that is what the player dropped it for.
      if (!took) void lookUp(titleFromPath(initialPaths[0] ?? ''));
    });
  }, [initialPaths, lookUp, takePaths]);

  const title = d.title.trim();
  // The picture the tile would wear: the store's portrait cover, then one the
  // store's search showed, then a file on disk, then the initials placeholder.
  const storeCover = coverUrlEdited
    ? details.coverUrl.trim() || null
    : details.coverUrl.trim() || meta?.coverUrl || match?.coverUrl || (match ? portraitOf(match.appId) : null);

  const browseExe = async () => {
    const picked = desktopOs() === 'linux'
      ? await pickAnyFile('Choose the game program', d.installDir || undefined)
      : await pickFile('Choose the game program', ['exe', 'bat', 'cmd'], d.installDir || undefined);
    if (picked) await takePaths([picked]);
  };

  const browseCover = async () => {
    const picked = await pickAnyFile('Choose cover art', d.installDir || undefined);
    if (picked) set('coverPath', picked);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;
    setBusy(true);
    try {
      const appId = match?.appId ?? coverAppId;
      const reviewedCover = coverUrlEdited
        ? details.coverUrl.trim()
        : details.coverUrl.trim() || meta?.coverUrl || match?.coverUrl || (match ? portraitOf(match.appId) : '');
      const reviewedMeta = metadataForReview(meta, { ...details, coverUrl: reviewedCover }, title, appId, detailsEdited);
      onAdd(buildGame(d, reviewedMeta, appId), fetchMeta);
      // The dialog has done its job, so it closes rather than leaving the
      // player looking at a form for the game they just added.
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const text = (key: keyof DetailsDraft, label: string, placeholder = '', wide = false) => (
    <label className={wide ? 'orbit-field is-wide' : 'orbit-field'}>
      <span>{label}</span>
      <input className="orbit-input" value={details[key]} onChange={(event) => editDetails(key, event.target.value)} placeholder={placeholder} spellCheck={false} />
    </label>
  );
  const cover = d.coverPath ? fileSrc(d.coverPath) : storeCover;

  return (
    <Modal
      title="Add a game"
      size="lg"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CheckboxInline checked={fetchMeta} onChange={setFetchMeta} label="Look up its cover and details" />
          <div className="flex gap-2">
            <button type="button" className="orbit-btn-plain" onClick={onClose}>Cancel</button>
            <button type="button" className="orbit-play is-small" onClick={submit} disabled={!title || busy}>{busy ? 'Adding' : 'Add game'}</button>
          </div>
        </div>
      }
    >
      <form onSubmit={submit} className="orbit-add">
        <div className="orbit-add-face">
          <div className="orbit-add-faceart">
            {cover
              ? <img src={cover} alt="" />
              : title && <div className="orbit-plaincover" style={{ '--hue': hashHue(title) } as CSSProperties} aria-hidden><b>{title}</b></div>}
          </div>
          <div className="min-w-0">
            <label className="orbit-field">
              <span>Name</span>
              <span className="orbit-inline">
                <input
                  autoFocus
                  className="orbit-input"
                  value={d.title}
                  onChange={(event) => editTitle(event.target.value)}
                  placeholder="Hollow Knight"
                  aria-label="Game title"
                />
                <button type="button" className="orbit-btn-solid" onClick={() => void lookUp(d.title)} disabled={looking || title.length < 2}>
                  {looking ? 'Looking' : 'Look it up'}
                </button>
              </span>
            </label>
            {looked && !looking && !match && <p className="orbit-setnote mt-2">No store page has that name. You can add it anyway.</p>}
            {matches.length > 1 && (
              <div className="orbit-setchips mt-3" role="group" aria-label="Which game is it?">
                {matches.slice(0, 5).map((choice) => (
                  <button key={choice.appId} type="button" aria-pressed={choice.appId === match?.appId} onClick={() => void takeMatch(choice)}>{choice.name}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        <section>
          <h3>Where it is</h3>
          <label className="orbit-field">
            <span>Program</span>
            <span className="orbit-inline">
              <input
                className="orbit-input"
                value={d.exePath}
                onChange={(event) => set('exePath', event.target.value)}
                placeholder={desktopOs() === 'linux' ? '/home/you/Games/Hollow Knight/hollow_knight' : 'D:\\Games\\Hollow Knight\\hollow_knight.exe'}
                spellCheck={false}
              />
              <button type="button" className="orbit-btn-solid" disabled={!native} onClick={() => void browseExe()}>Browse</button>
            </span>
          </label>
          {d.installDir && <p className="orbit-setnote mt-2 break-all">{d.installDir}</p>}
          {!d.exePath.trim() && !d.installDir.trim() && (
            <p className="orbit-setnote mt-2">Without a program the game goes on the Backlog. You can choose one later.</p>
          )}
          {dropped.some((path) => /\.lnk$/i.test(path)) && (
            <p className="orbit-setproblem">A Windows shortcut does not say where the game is. Choose its .exe instead.</p>
          )}
          {programs.length > 1 && (
            <div className="orbit-add-programs" role="group" aria-label="Which program starts the game?">
              <p className="orbit-setnote">There are several programs here. Which one starts the game?</p>
              {programs.map((program) => (
                <button key={program.exePath} type="button" aria-pressed={program.exePath === d.exePath} onClick={() => void takeExe(program.exePath)}>
                  <span className="truncate">{baseName(program.exePath)}</span>
                  <span className="shrink-0">{fmtBytes(program.sizeBytes)}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3>Cover</h3>
          <div className="orbit-inline mb-3">
            <input
              className="orbit-input"
              value={d.coverPath ?? ''}
              onChange={(event) => set('coverPath', event.target.value || null)}
              placeholder={storeCover ? 'Using the store cover' : 'Orbit looks for one'}
              aria-label="Cover file"
              spellCheck={false}
            />
            <button type="button" className="orbit-btn-solid" disabled={!native} onClick={() => void browseCover()}>Browse</button>
          </div>
          <PortraitBrowser
            resetKey={title}
            disabled={title.length < 2}
            selected={details.coverUrl}
            load={(page) => findArtworkChoices(title, match?.appId ?? coverAppId, page)}
            onFound={(found) => {
              if (found.appId) setCoverAppId(found.appId);
            }}
            onChoose={(pick) => {
              editDetails('coverUrl', pick.url);
              set('coverPath', null);
            }}
          />
        </section>

        <section>
          <h3>In your library</h3>
          <div className="orbit-add-grid">
            <label className="orbit-field">
              <span>Status</span>
              <Select value={d.status} onChange={(status) => set('status', status)} ariaLabel="Status" options={STATUS_OPTIONS} />
            </label>
            <label className="orbit-field">
              <span>Size in GB</span>
              <input type="number" min={0} step={0.1} className="orbit-input" value={d.sizeGb} onChange={(event) => set('sizeGb', Number(event.target.value))} />
            </label>
            <label className="orbit-field is-wide">
              <span>Notes</span>
              <input className="orbit-input" value={d.notes} onChange={(event) => set('notes', event.target.value)} />
            </label>
            <CheckboxInline checked={d.favorite} onChange={(favorite) => set('favorite', favorite)} label="Favorite" />
          </div>
        </section>

        {looked && (
          <details>
            <summary>Details</summary>
            <div className="orbit-add-grid">
              {text('developer', 'Developer')}
              {text('releaseYear', 'Year', '2017')}
              {text('rating', 'Score out of 100')}
              {text('genres', 'Genres', 'Action, Platformer')}
              <label className="orbit-field is-wide">
                <span>About</span>
                <textarea className="orbit-input orbit-textarea" value={details.summary} onChange={(event) => editDetails('summary', event.target.value)} />
              </label>
              {text('coverUrl', 'Cover from the web', 'https://', true)}
              {text('backgroundUrl', 'Wide picture from the web', 'https://', true)}
            </div>
          </details>
        )}

        <p className="orbit-setnote">
          To add many at once, use <button type="button" className="underline underline-offset-4" onClick={onOpenLaunchers}>Launchers</button>.
        </p>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function blank(): Draft {
  return {
    title: '',
    exePath: '',
    installDir: '',
    drive: '',
    sizeGb: 0,
    status: 'backlog',
    favorite: false,
    notes: '',
    coverPath: null,
  };
}

/** The last piece of a path, whichever separator it was written with. */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** A file or folder name is a title guess; ignore versions and build directories. */
function titleFromPath(path: string): string {
  return gameTitleFromPath(path);
}

function driveOf(folder: string): string {
  return /^[a-z]:/i.test(folder) ? folder.slice(0, 2).toUpperCase() : '';
}

/** The portrait cover the store keeps for an app, which is what a tile wants. */
export function portraitOf(appId: number): string {
  return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`;
}

/**
 * What a dropped program can say about itself.
 *
 * A field the file cannot answer is left `undefined` rather than blanked, so
 * spreading this over a draft never throws away something the player filled in.
 */
async function describeExe(exe: string): Promise<Partial<Draft>> {
  const executableFolder = exe.replace(/[\\/][^\\/]*$/, '');
  const installDir = gameFolderFromExecutable(exe) || executableFolder;
  const out: Partial<Draft> = {
    title: gameTitleFromExecutable(exe) || baseName(executableFolder),
    exePath: exe,
    installDir,
    drive: driveOf(installDir),
  };
  try {
    const info = await exeInfo(exe);
    // The executable may be called Launcher or Shipping; keep the folder-based
    // title guess instead of replacing it with that internal program name.
    if (info.sizeBytes > 0) out.sizeGb = Math.round((info.sizeBytes / 1e9) * 10) / 10;
    if (info.coverPath) out.coverPath = info.coverPath;
    if (info.drive) out.drive = info.drive;
  } catch {
    // A path that cannot be measured is still worth adding.
  }
  return out;
}

/**
 * Save exactly what the review form shows, including any corrections the player
 * made to the catalogue's name, author, cover or other details.
 */
function metadataForReview(
  meta: MetaData | null,
  details: DetailsDraft,
  title: string,
  appId: number | null,
  edited: boolean,
): MetaData | null {
  const hasManualDetails = Object.values(details).some((value) => value.trim() !== '');
  if (!meta && appId === null && !hasManualDetails) return null;

  const year = Number(details.releaseYear.trim());
  const rating = Number(details.rating.trim());
  const genres = details.genres
    .split(',')
    .map((genre) => genre.trim())
    .filter(Boolean);

  return {
    summary: details.summary.trim(),
    genres,
    developer: details.developer.trim(),
    releaseYear: Number.isFinite(year) && year > 0 ? Math.trunc(year) : null,
    rating: details.rating.trim() !== '' && Number.isFinite(rating) ? rating : null,
    coverUrl: details.coverUrl.trim() || null,
    backgroundUrl: details.backgroundUrl.trim() || null,
    headerUrl: meta?.headerUrl ?? null,
    name: meta?.name ?? title,
    steamAppId: meta?.steamAppId ?? appId,
    source: meta?.source,
    ...(meta?.edited || edited ? { edited: true } : {}),
  };
}

/**
 * Turn the form into the row the database expects.
 *
 * A game with no program still saves, as a timer only: that is the honest
 * outcome, and the launch settings on the game itself can fill the gap later.
 *
 * The store match travels with the game as its starting details, so a cover and
 * a proper name are there even when the lookups are turned off, and the app id
 * is what the achievements and the artwork picker read later.
 */
export function buildGame(d: Draft, meta: MetaData | null, appId: number | null): Game {
  const launch: LaunchTarget = launchForAddedProgram(d.exePath, d.installDir || null);

  return {
    id: uid(),
    title: d.title.trim(),
    // The add dialog is the library's own door, so what comes through it is in
    // the library even when there is no program to start yet. A game written
    // down on the Backlog is planned instead, and the two are not the same.
    inLibrary: true,
    launch,
    exePath: d.exePath || null,
    installDir: d.installDir || null,
    drive: d.drive || driveOf(d.installDir),
    sizeBytes: Math.round(d.sizeGb * 1e9),
    sizeGb: d.sizeGb,
    status: d.status,
    favorite: d.favorite,
    manualPlaySecs: 0,
    playSecs: 0,
    lastPlayed: null,
    addedAt: new Date().toISOString(),
    notes: d.notes,
    hue: hashHue(d.title),
    coverPath: d.coverPath,
    sessionCount: 0,
    longestSecs: 0,
    running: false,
    companions: [],
    ...(meta || appId
      ? {
          meta: {
            ...(meta ?? {
              summary: '',
              genres: [],
              developer: '',
              releaseYear: null,
              rating: null,
            }),
            name: meta?.name ?? d.title.trim(),
            steamAppId: meta?.steamAppId ?? appId,
            source: meta?.source ?? 'steam',
          },
        }
      : {}),
  };
}
