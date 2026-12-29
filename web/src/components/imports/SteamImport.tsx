import { useEffect, useState } from 'react';
import type { Game, SteamGame } from '../../types';
import { isNative, steamLibrary } from '../../services/native';
import { fetchMetadata } from '../../services/metadata';
import { fetchHltb } from '../../services/hltb';
import { fmtBytes, fmtDate, hashHue, uid } from '../../utils/format';
import { DesktopOnly, ImportPath, ImportSheet, ImportTools } from './ImportSheet';
import { CheckboxBox } from '../ui/Checkbox';
import { isSteamGame } from '../../utils/steam';
import { ArtworkThumb } from '../ui/ArtworkThumb';

/**
 * Bring games over from the Steam library installed on this PC.
 *
 * Nothing here is automatic. The library is only read when this page is opened,
 * every game arrives unticked, and a game is only added once it has been ticked,
 * so a Steam account with two hundred games never lands in the library by
 * surprise - not even most of it.
 *
 * Opening it from Add game files a game in the library the same way, since that
 * is where it was opened from. Opening it from Settings is about the Steam
 * library itself, so what comes in is written down as waiting on the Backlog.
 */
export function SteamImport({
  existing,
  fetchMeta,
  onAdd,
  onUpdate,
  onRemoveSteam,
  onClose,
  from = 'library',
  steamPath,
  onSteamPath,
}: {
  existing: Game[];
  /** Whether the player wants details and artwork fetched as games come in. */
  fetchMeta: boolean;
  onAdd: (games: Game[]) => void;
  onUpdate: (id: string, patch: Partial<Game>) => void;
  /** Removes every game that came in from Steam. Confirmed by the caller. */
  onRemoveSteam: () => void;
  onClose: () => void;
  /**
   * Which door this was opened from, which decides how games are filed.
   *
   * From the library's own Add game dialog they land in the library, with
   * nothing in the Backlog said about them. From the Backlog they are written
   * down as planned, which is what a list of games to play next is for.
   */
  from?: 'library' | 'backlog';
  /** Where the player says Steam is, kept in Settings and edited from here. */
  steamPath?: string;
  onSteamPath: (path: string) => void;
}) {
  const [rows, setRows] = useState<(SteamGame & { include: boolean })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [manual, setManual] = useState('');

  /** Games already here, by Steam id and by name, so nothing arrives twice. */
  const byId = existing.filter((g) => g.meta?.steamAppId).map((g) => g.meta!.steamAppId!);
  const byTitle = existing.map((g) => g.title.trim().toLowerCase());
  const fromSteam = existing.filter(isSteamGame);

  const scan = async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await steamLibrary(steamPath ? [steamPath] : undefined);
      // Steam hands the library over in no particular order; most recently
      // played first is the order that makes this dialog useful.
      found.sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0));
      setRows(
        found.map((g) => ({
          ...g,
          // Unticked, including the ones that are not in the library yet:
          // arriving already chosen is how two hundred games get added by
          // accident. Selecting is one click away, for all of them at once.
          include: false,
        })),
      );
      if (found.length === 0) {
        setError(
          'Nothing was found to import. If Steam is installed somewhere unusual, add a game by its app id below.',
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Opening the dialog is the opt-in, so it reads the library straight away; a
  // second click to confirm would only be ceremony.
  useEffect(() => {
    if (isNative()) void scan();
    else setRows([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (appId: number) =>
    setRows((list) => (list ?? []).map((r) => (r.appId === appId ? { ...r, include: !r.include } : r)));

  /**
   * Artwork, description and completion times, once the games are already saved.
   *
   * Nothing here can fail the import: a store that does not know a title leaves
   * the game exactly as it was added.
   */
  const enrich = async (games: Game[]) => {
    if (!fetchMeta) return;
    await Promise.all(
      games.map(async (g) => {
        const [meta, hltb] = await Promise.allSettled([
          fetchMetadata(g.title, g.meta?.steamAppId ?? undefined),
          fetchHltb(g.title),
        ]);
        onUpdate(g.id, {
          ...(meta.status === 'fulfilled' ? { meta: meta.value, title: meta.value.name || g.title } : {}),
          ...(hltb.status === 'fulfilled' ? { hltb: hltb.value } : {}),
        });
      }),
    );
  };

  const addSelected = async () => {
    const chosen = (rows ?? []).filter((r) => r.include);
    if (chosen.length === 0) return;
    setSaving(true);
    try {
      // The arrow matters: `map` hands the index as the second argument, and
      // the second argument here is what decides whether a game is a plan.
      const games = chosen.map((r) => gameFromSteam(r, from === 'backlog'));
      onAdd(games);
      onClose();
      // Metadata and playtime are enrichment, not part of adding. Let the modal
      // close as soon as the selected library entries are saved.
      void enrich(games);
    } finally {
      setSaving(false);
    }
  };

  /** One game, added by the store link or app id that was pasted. */
  const addPasted = async () => {
    const appId = Number(/\d{3,}/.exec(manual)?.[0] ?? 0);
    if (!appId) {
      setError('That does not look like a Steam app id. The number in a store page URL is the one to paste.');
      return;
    }
    setSaving(true);
    try {
      // The store page brings the real name, so the placeholder never sticks.
      const meta = fetchMeta ? await fetchMetadata('', appId).catch(() => null) : null;
      const title = meta?.name || `Steam app ${appId}`;
      const game: Game = {
        ...gameFromSteam({ appId, name: title, installDir: '', sizeBytes: 0, lastPlayed: null, library: '' }),
        title,
        meta: meta ?? undefined,
      };
      onAdd([game]);
      setManual('');
      onClose();
      if (fetchMeta) void enrich([game]);
    } finally {
      setSaving(false);
    }
  };

  const visible = (rows ?? []).filter((r) => !filter || r.name.toLowerCase().includes(filter.toLowerCase()));
  const chosen = (rows ?? []).filter((r) => r.include);

  /** Whether a game is already in the library, and so listed but not tickable. */
  const isKnown = (r: SteamGame) =>
    byId.includes(r.appId) || byTitle.includes(r.name.trim().toLowerCase());

  /** Every tickable game in the whole library, and the ones on screen. */
  const tickable = (rows ?? []).filter((r) => !isKnown(r));
  const inView = visible.filter((r) => !isKnown(r));
  const allChosen = inView.length > 0 && inView.every((r) => r.include);

  /**
   * Tick or untick everything on screen at once.
   *
   * It follows the filter rather than the whole library, because selecting two
   * hundred games that a search was hiding is the accident this dialog exists
   * to avoid.
   */
  const toggleAll = () => {
    const ids = new Set(inView.map((r) => r.appId));
    setRows((list) => (list ?? []).map((r) => (ids.has(r.appId) ? { ...r, include: !allChosen } : r)));
  };

  return (
    <ImportSheet
      title="Games from Steam"
      subtitle="Orbit reads the Steam library on this PC. Games you add start through Steam."
      chosen={chosen.length}
      total={tickable.length}
      size={fmtBytes(chosen.reduce((sum, row) => sum + row.sizeBytes, 0))}
      saving={saving}
      onAdd={() => void addSelected()}
      onClose={onClose}
    >
      <DesktopOnly />
      <ImportTools filter={filter} onFilter={setFilter} inView={inView.length} allChosen={allChosen} onToggleAll={toggleAll} busy={busy} onScan={() => void scan()} />
      {error && <p className="orbit-setnote">{error}</p>}
      {(rows?.length ?? 0) > 0 && (
        <ul>
          {visible.map((row) => {
            const known = isKnown(row);
            return (
              <li key={row.appId} className="orbit-importrow" data-known={known || undefined}>
                <CheckboxBox checked={row.include} onChange={() => toggle(row.appId)} disabled={known} title={known ? 'Already in the library' : row.name} />
                <ArtworkThumb title={row.name} appId={row.appId} lookup />
                <div className="orbit-importrow-copy">
                  <b>{row.name}</b>
                  <em>
                    {known ? 'Already in the library' : row.lastPlayed ? `Last played ${fmtDate(new Date(row.lastPlayed * 1000).toISOString())}` : 'Never played'}
                  </em>
                </div>
                <span className="orbit-importrow-meta">{fmtBytes(row.sizeBytes)}</span>
              </li>
            );
          })}
        </ul>
      )}
      {(rows?.length ?? 0) > 0 && visible.length === 0 && <p className="orbit-setnote">No game here has that name.</p>}

      <div className="orbit-add-grid">
        <label className="orbit-field">
          <span>Add one that is not installed</span>
          <span className="orbit-inline">
            <input className="orbit-input" value={manual} onChange={(event) => setManual(event.target.value)} placeholder="Store link or app id" spellCheck={false} />
            <button type="button" className="orbit-btn-solid" onClick={() => void addPasted()} disabled={!manual.trim() || saving}>Add</button>
          </span>
        </label>
        <ImportPath label="Where Steam is installed" prompt="Where is Steam installed?" value={steamPath} onChange={onSteamPath} />
      </div>

      {fromSteam.length > 0 && (
        <div className="orbit-setrow">
          <p className="orbit-setnote">
            {fromSteam.length} {fromSteam.length === 1 ? 'game' : 'games'} in your library came from Steam. Removing them also removes their sessions and notes. The games stay installed.
          </p>
          <button type="button" className="orbit-btn-plain is-danger shrink-0" onClick={onRemoveSteam}>Remove them all</button>
        </div>
      )}
    </ImportSheet>
  );
}

/**
 * A Steam game as a row Orbit can store.
 *
 * The launch target is `steam`, which the launch editor never offers: a game
 * brought in this way has to go through Steam to start, so Orbit hands it over
 * rather than guessing at an .exe inside the install folder.
 */
export function gameFromSteam(r: SteamGame, planned = false): Game {
  const sizeBytes = r.sizeBytes || 0;
  return {
    id: uid(),
    title: r.name,
    launch: { kind: 'steam', appId: r.appId },
    exePath: null,
    installDir: r.installDir || null,
    drive: r.installDir.slice(0, 2).toUpperCase(),
    sizeBytes,
    sizeGb: Math.round((sizeBytes / 1e9) * 10) / 10,
    status: 'backlog',
    // A game page opened from the Backlog is a plan: it says "I mean to play
    // this" without pretending the game is on a shelf it has never been on.
    ...(planned ? { planned: true } : {}),
    favorite: false,
    manualPlaySecs: 0,
    playSecs: 0,
    lastPlayed: null,
    addedAt: new Date().toISOString(),
    notes: '',
    hue: hashHue(r.name),
    coverPath: null,
    meta: {
      summary: '',
      genres: [],
      developer: '',
      releaseYear: null,
      rating: null,
      steamAppId: r.appId,
      source: 'steam',
    },
    sessionCount: 0,
    longestSecs: 0,
    running: false,
    companions: [],
  };
}
