import { useCallback, useEffect, useRef, useState } from 'react';
import { saveHintsOf } from '../services/native';
import { fetchSync, finishSync, forgetPc, partIsOn, syncLibrary, type SavedGameRef, type SaveMove, type SyncedPc, type SyncOutcome } from '../services/sync';
import type { Game, Settings } from '../types';
import { applyExtras, collectExtras } from '../utils/syncExtras';
import { announce } from '../utils/toast';

const KEPT = 'orbit.sync.pcs';
/** Coming back to the window syncs again after this long. */
const STALE = 15 * 60_000;

/** Two PCs have new saves for one game, and only the player knows which to keep. */
export interface SaveChoice {
  game: SavedGameRef;
  from: string;
  hereAt: number;
  thereAt: number;
}

const errorText = (error: unknown) => String(error).replace(/^Error:\s*/, '');
const several = (count: number, one: string, many: string) => (count > 0 ? [`${count.toLocaleString()} ${count === 1 ? one : many}`] : []);

/** What a sync brought, as one line, or nothing. */
export function broughtLine({ games, sessions, journal, changes }: SyncOutcome['brought']): string | null {
  const parts = [
    ...several(games, 'game', 'games'),
    ...several(sessions, 'session', 'sessions'),
    ...several(journal, 'journal change', 'journal changes'),
    ...several(changes, 'other change', 'other changes'),
  ];
  return parts.length > 0 ? `${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')} came over` : null;
}

function keptPcs(): SyncedPc[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function savedGames(settings: Settings, games: readonly Game[]): SavedGameRef[] {
  if (!partIsOn(settings.sync, 'saves')) return [];
  const chosen = new Set(settings.saves?.auto ?? []);
  return games.filter((game) => chosen.has(game.id)).map((game) => ({
    id: game.id,
    title: game.title,
    publisher: game.meta?.developer?.trim() || null,
    dir: settings.saves?.dirs?.[game.id] ?? null,
    ...saveHintsOf(game),
  }));
}

/** Keeps this PC in step with the others: when asked, and by itself if allowed. */
export function useSync({
  ready,
  games,
  settings,
  setSettings,
  standAside,
  playing,
  onOpen,
}: {
  ready: boolean;
  games: Game[];
  settings: Settings | null;
  setSettings: (patch: (current: Settings) => Partial<Settings>) => void;
  /** Runs work while the library keeps its own changes back. */
  standAside: <T>(work: () => Promise<T>) => Promise<T>;
  /** A game is running, so its hours and saves are not final yet. */
  playing: boolean;
  onOpen: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [pcs, setPcs] = useState<SyncedPc[]>(keptPcs);
  const [choices, setChoices] = useState<SaveChoice[]>([]);
  /** Games another PC has saves for, with nowhere to put them here. */
  const [homeless, setHomeless] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const last = useRef(0);
  const running = useRef(false);
  const asking = useRef(new Set<string>());
  const now = useRef({ games, settings, onOpen });
  now.current = { games, settings, onOpen };

  const takeMoves = (refs: SavedGameRef[], moves: [string, SaveMove][]): string[] => {
    const byId = new Map(moves);
    const of = (id: string) => byId.get(id);
    setChoices(refs.flatMap((game) => {
      const move = of(game.id);
      return move?.kind === 'both' ? [{ game, from: move.from, hereAt: move.hereAt, thereAt: move.thereAt }] : [];
    }));
    setHomeless(refs.filter((game) => of(game.id)?.kind === 'noFolder').map((game) => game.title));
    return moves.flatMap(([id, move]) => (move.kind === 'failed' ? [`${refs.find((game) => game.id === id)?.title}: ${move.reason}`] : []));
  };

  const syncNow = useCallback(async (asked = true) => {
    const place = now.current.settings?.sync?.place;
    if (!place || running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await fetchSync(place);
      const outcome = await standAside(async () => {
        const { settings, games } = now.current;
        return syncLibrary(settings!.sync!, collectExtras(settings!, games));
      });
      setSettings((current) => ({ ...applyExtras(current, outcome.extras), ...(current.sync?.joining && { sync: { ...current.sync, joining: false } }) }));
      setPcs(outcome.devices);
      localStorage.setItem(KEPT, JSON.stringify(outcome.devices));
      last.current = Date.now();

      const { settings, games } = now.current;
      const refs = savedGames(settings!, games);
      const moves = await finishSync(place, refs, settings!.saves?.backupRoot?.trim() || null);
      const failed = takeMoves(refs, moves);
      if (failed.length > 0) setError(failed.join('\n'));
      const waiting = moves.filter(([, move]) => move.kind === 'both').map(([id]) => id);
      // Said once for each game. After that the page keeps the question.
      const both = waiting.filter((id) => !asking.current.has(id)).length;
      asking.current = new Set(waiting);
      const line = broughtLine(outcome.brought);
      if (both > 0 && !asked) {
        announce({
          text: `${both === 1 ? 'One game has' : `${both} games have`} new saves on two PCs`,
          detail: 'Choose which to keep. Nothing was replaced.',
          sticky: true,
          actions: [{ label: 'Choose', onSelect: () => now.current.onOpen() }, { label: 'Later', onSelect: () => undefined }],
        });
      } else if (line || (asked && waiting.length === 0)) {
        announce({ text: line ?? (outcome.devices.length > 1 ? 'Every PC is up to date' : 'This PC is ready. Set up Sync on the other one next.') });
      }
    } catch (reason) {
      setError(errorText(reason));
      // By itself it stays quiet: being offline is not news. The page says so.
      if (asked) announce({ text: errorText(reason), tone: 'error' });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [setSettings, standAside]);

  const choose = async (choice: SaveChoice, keep: 'here' | 'there') => {
    const { settings } = now.current;
    if (!settings?.sync?.place || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const [[, move]] = await finishSync(settings.sync.place, [choice.game], settings.saves?.backupRoot?.trim() || null, keep);
      if (move.kind === 'failed') throw new Error(move.reason);
      setChoices((all) => all.filter((item) => item !== choice));
      announce({ text: `Kept the ${choice.game.title} save from ${keep === 'here' ? 'this PC' : choice.from}`, detail: 'The other one is in Saves.' });
    } catch (reason) {
      announce({ text: errorText(reason), tone: 'error' });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const forget = async (pc: SyncedPc) => {
    const place = now.current.settings?.sync?.place;
    if (!place) return;
    try {
      await forgetPc(place, pc.id);
      const rest = pcs.filter((item) => item.id !== pc.id);
      setPcs(rest);
      localStorage.setItem(KEPT, JSON.stringify(rest));
    } catch (reason) {
      announce({ text: errorText(reason), tone: 'error' });
    }
  };

  // Nothing of an old place is left on the page once this PC has left it.
  const left = Boolean(settings) && !settings?.sync?.place;
  useEffect(() => {
    if (!left) return;
    localStorage.removeItem(KEPT);
    setPcs([]);
    setChoices([]);
    setHomeless([]);
    setError(null);
  }, [left]);

  // On opening, a little after everything else, and again once a game ends.
  const auto = ready && Boolean(settings?.sync?.place) && settings?.sync?.auto !== false && !settings?.sync?.joining;
  useEffect(() => {
    if (!auto || playing) return;
    const timer = setTimeout(() => void syncNow(false), 6000);
    const onFocus = () => {
      if (Date.now() - last.current > STALE) void syncNow(false);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [auto, playing, syncNow]);

  return { busy, pcs, choices, homeless, error, syncNow, choose, forget };
}

export type SyncState = ReturnType<typeof useSync>;
