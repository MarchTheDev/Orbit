import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cloud, CloudDownload, CloudUpload, LoaderCircle } from 'lucide-react';
import type { Game, Settings } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Cover } from '../ui/Cover';
import { ContextMenu, type MenuItem } from '../ui/ContextMenu';
import { Modal } from '../ui/Modal';
import { cn } from '../../utils/cn';
import { useDragReorder } from '../../hooks/useDragReorder';
import { takePlace } from '../../utils/reorder';
import { cloudAccounts, cloudCopy, cloudFetch, restoreCloudText, restoreFromCloud, cloudGameOf, cloudLabel, cloudSkipOf, cloudStatus, cloudTransfer, savesWithClouds, sendToClouds, trackCloud, backupSave, isNative, saveHintsOf, savePlaceOf, type CloudAccount } from '../../services/native';
import { CloudCard, restoreCount } from './CloudCard';

const CLOUD_ORDER_KEY = 'orbit.cloudOrder';

function cachedCloudOrder(saved: string[] | undefined): string[] {
  if (saved && saved.length > 0) return saved;
  try {
    const raw = localStorage.getItem(CLOUD_ORDER_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function rememberCloudOrder(ids: string[]) {
  try {
    localStorage.setItem(CLOUD_ORDER_KEY, JSON.stringify(ids));
  } catch {
    // The settings write is the copy that survives a cleared page. This is only the immediate cache.
  }
}

/**
 * The cloud page on Saves.
 *
 * Games come first. Connected clouds are a tick list. Adding one is in Settings.
 */
export function CloudPanel({
  settings,
  setSettings,
  games = [],
}: {
  settings: Settings;
  setSettings: (patch: Partial<Settings>) => void;
  games?: Game[];
}) {
  const accounts = cloudAccounts(settings.saves);
  const skip = new Set(cloudSkipOf(settings.saves));
  const dirs = settings.saves?.dirs ?? {};
  const cloudOrder = cachedCloudOrder(settings.saves?.cloudOrder);
  const known = [...games]
    .filter((game) => !!dirs[game.id]?.trim())
    .sort((a, b) => {
      const ai = cloudOrder.indexOf(a.id);
      const bi = cloudOrder.indexOf(b.id);
      if (ai === -1 && bi === -1) return a.title.localeCompare(b.title);
      if (ai === -1) return 1;
      if (bi === -1) return -1;
      return ai - bi;
    });
  const chosen = known.filter((game) => !skip.has(game.id));
  const ticked = accounts.filter((account) => account.on !== false);

  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState<boolean | null>(null);
  const [update, setUpdate] = useState(false);
  const [latest, setLatest] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gameQuery, setGameQuery] = useState('');
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [restoreAsk, setRestoreAsk] = useState<{ account: CloudAccount; games: Game[] } | null>(null);
  const [picking, setPicking] = useState(false);
  const gamesList = useRef<HTMLUListElement>(null);
  const orderIds = useRef<string[]>([]);
  orderIds.current = known.map((game) => game.id);
  const { bind: bindGame, dragging } = useDragReorder(
    (fromId, toId) => {
      const cloudOrder = takePlace(orderIds.current, fromId, toId);
      (setSettings as (patch: (current: Settings) => Partial<Settings>) => void)((current) => ({
        saves: { ...current.saves, cloudOrder },
      }));
    },
    { container: gamesList, fromButtons: true, grid: true, hold: true },
  );

  const refresh = () => {
    if (!isNative()) {
      setReady(false);
      return;
    }
    void cloudStatus()
      .then((status) => {
        setReady(status.ready);
        setUpdate(!!status.update);
        setLatest(status.latest ?? '');
      })
      .catch(() => setReady(false));
  };

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    const saved = settings.saves?.cloudOrder ?? [];
    if (saved.length > 0) {
      rememberCloudOrder(saved);
      return;
    }
    const cached = cachedCloudOrder(undefined);
    if (cached.length === 0) return;
    (setSettings as (patch: (current: Settings) => Partial<Settings>) => void)((current) => {
      if ((current.saves?.cloudOrder ?? []).length > 0) return {};
      return { saves: { ...current.saves, cloudOrder: cached } };
    });
  }, [settings.saves?.cloudOrder, setSettings]);

  const write = (patch: { clouds?: CloudAccount[]; cloudAuto?: boolean; cloudSkip?: string[] }) => {
    (setSettings as (patch: (current: Settings) => Partial<Settings>) => void)((current) => ({
      saves: savesWithClouds(current.saves, patch),
    }));
  };

  const fail = (e: unknown) => setError(String(e).replace(/^Error:\s*/, ''));

  const getRclone = async (replace = false) => {
    setBusy(replace ? 'update' : 'fetch');
    setError(null);
    setNote(null);
    try {
      setNote(await cloudFetch(replace));
      refresh();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const setIncluded = (remote: string, on: boolean) => {
    write({
      clouds: accounts.map((item) => (item.remote === remote ? { ...item, on } : item)),
    });
  };

  const setFolder = (remote: string, folder: string | undefined) => {
    write({
      clouds: accounts.map((item) => (item.remote === remote ? { ...item, folder } : item)),
    });
  };

  const setSkipped = (id: string, skipped: boolean) => {
    const next = new Set(cloudSkipOf(settings.saves));
    if (skipped) next.add(id);
    else next.delete(id);
    write({ cloudSkip: [...next] });
  };

  const setVisible = (on: boolean) => {
    const next = new Set(cloudSkipOf(settings.saves));
    for (const game of shown) {
      if (on) next.delete(game.id);
      else next.add(game.id);
    }
    write({ cloudSkip: [...next] });
  };

  const backupTo = async (targets: CloudAccount[], gamesToSend = chosen) => {
    if (accounts.length === 0) {
      setError('Sign in to a cloud first.');
      return;
    }
    if (gamesToSend.length === 0) {
      setError('Choose a game with a save folder.');
      return;
    }
    if (targets.length === 0) {
      setError('Choose a cloud.');
      return;
    }
    setBusy('up');
    setError(null);
    setNote(null);
    try {
      await trackCloud('backup', async () => {
        for (const game of gamesToSend) {
          try {
            await backupSave(game.id, game.title, dirs[game.id] ?? null, saveHintsOf(game), savePlaceOf(game, settings));
          } catch {
            // A game whose folder cannot be copied is left. The others still go.
          }
        }
        setNote(await sendToClouds(targets, 'all', settings.saves?.backupRoot, gamesToSend.map((game) => cloudGameOf(game, dirs[game.id]))));
      });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const sendOne = async (account: CloudAccount) => {
    setBusy(`send-${account.remote}`);
    setError(null);
    setNote(null);
    try {
      if (chosen.length === 0) {
        setError('Choose a game with a save folder.');
        return;
      }
      setNote(await cloudCopy(true, account.remote, account.own, settings.saves?.backupRoot, account.folder, chosen.map((game) => cloudGameOf(game, dirs[game.id]))));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const askRestore = (account: CloudAccount, gamesToRestore: Game[]) => {
    if (gamesToRestore.length === 0) {
      setError('Choose a game to restore.');
      return;
    }
    setError(null);
    setPicking(false);
    setRestoreAsk({ account, games: gamesToRestore });
  };

  const restoreChosen = async (account: CloudAccount, gamesToRestore: Game[]) => {
    setBusy(`down-${account.remote}`);
    setError(null);
    setNote(null);
    try {
      setNote(await restoreFromCloud(
        account,
        settings.saves?.backupRoot,
        gamesToRestore.map((game) => cloudGameOf(game, dirs[game.id])),
      ));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const copyFrom = async (from: CloudAccount, to: CloudAccount) => {
    setBusy(`copy-${to.remote}`);
    setError(null);
    setNote(null);
    try {
      setNote(await cloudTransfer(from.remote, from.own, to.remote, to.own, from.folder));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const query = gameQuery.trim().toLowerCase();
  const shown = known.filter((game) => !query || game.title.toLowerCase().includes(query));
  const menuGame = menu ? known.find((game) => game.id === menu.id) ?? null : null;
  const menuItems: MenuItem[] = menuGame
    ? [
        { kind: 'label', label: menuGame.title },
        ...(accounts.length > 1
          ? [
              { kind: 'label' as const, label: 'Sync to the cloud' },
              ...accounts.map((cloud) => ({
                label: cloudLabel(cloud, accounts),
                icon: CloudUpload,
                disabled: !isNative() || busy !== null,
                onSelect: () => void backupTo([cloud], [menuGame]),
              })),
              {
                label: 'All clouds',
                icon: CloudUpload,
                disabled: !isNative() || busy !== null,
                onSelect: () => void backupTo(accounts, [menuGame]),
              },
              { kind: 'label' as const, label: 'Restore from the cloud' },
              ...accounts.map((cloud) => ({
                label: cloudLabel(cloud, accounts),
                icon: CloudDownload,
                disabled: !isNative() || busy !== null,
                onSelect: () => askRestore(cloud, [menuGame]),
              })),
            ]
          : [
              {
                label: 'Sync to the cloud',
                icon: CloudUpload,
                disabled: !isNative() || busy !== null,
                onSelect: () => void backupTo(accounts.slice(0, 1), [menuGame]),
              },
              ...(accounts.length === 1
                ? [{
                    label: 'Restore from the cloud',
                    icon: CloudDownload,
                    disabled: !isNative() || busy !== null,
                    onSelect: () => askRestore(accounts[0], [menuGame]),
                  }]
                : []),
            ]),
      ]
    : [];

  const controls = (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h3 className="font-semibold">Games</h3>
            <p className="orbit-setnote">Drag a cover to rearrange it. Click one to include it. Right-click one to sync it or restore it.</p>
          </div>
          {known.length > 0 && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setVisible(true)} className="orbit-btn-plain">All</button>
              <button type="button" onClick={() => setVisible(false)} className="orbit-btn-plain">None</button>
            </div>
          )}
        </div>
        {known.length > 8 && (
          <input
            className="orbit-input w-full"
            value={gameQuery}
            onChange={(e) => setGameQuery(e.target.value)}
            placeholder="Find a game"
            spellCheck={false}
          />
        )}
        {known.length === 0 ? (
          <p className="orbit-setnote">None yet. Orbit looks for save folders on its own.</p>
        ) : (
          <ul ref={gamesList} className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-4 md:grid-cols-5">
            {shown.length === 0 && <li className="col-span-full text-xs text-muted">No match.</li>}
            {shown.map((game) => {
              const on = !skip.has(game.id);
              return (
                <li key={game.id} className={cn(dragging === game.id && 'opacity-90')}>
                  <button
                    type="button"
                    draggable={false}
                    data-orbit-save={game.id}
                    {...bindGame(game.id)}
                    onClick={() => setSkipped(game.id, on)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setMenu({ x: event.clientX, y: event.clientY, id: game.id });
                    }}
                    aria-pressed={on}
                    title={dirs[game.id]}
                    className="orbit-cloudpick"
                  >
                    <span className="orbit-cloudpick-cover">
                      <Cover game={game} className="aspect-[3/4] w-full" />
                    </span>
                    <span className="mt-1 block truncate text-xs font-semibold">{game.title}</span>
                    <span className="mt-0.5 block break-all text-xs leading-snug text-muted line-clamp-2">{dirs[game.id]}</span>
                    <span className={cn('mt-0.5 block text-xs', on ? 'text-fg' : 'text-muted')}>
                      {on ? 'Included' : 'Left out'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {ready === false && (
        <p className="orbit-setnote">rclone is not here yet. Get it in Settings, under Backups.</p>
      )}
      {update && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-2">
          <p className="orbit-setnote">A newer rclone is out{latest ? ` · ${latest}` : ''}.</p>
          <button
            type="button"
            disabled={!isNative() || busy !== null}
            onClick={() => void getRclone(true)}
            className="orbit-btn-solid"
          >
            {busy === 'update' ? 'Updating' : 'Update rclone'}
          </button>
        </div>
      )}

      <section className="space-y-2">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h3 className="font-semibold">Connected</h3>
            <p className="orbit-setnote">Tick a cloud to include it. Add one in Settings, under Backups.</p>
          </div>
        </div>
        {accounts.length === 0 && <p className="orbit-setnote">None yet.</p>}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!isNative() || ticked.length === 0 || chosen.length === 0 || busy !== null}
            onClick={() => void backupTo(ticked)}
            className="orbit-btn-solid"
          >
            {busy === 'up' ? <LoaderCircle className="size-3.5 animate-spin" /> : <CloudUpload />}
            {busy === 'up' ? 'Backing up' : 'Backup'}
          </button>
          <button
            type="button"
            disabled={!isNative() || accounts.length === 0 || chosen.length === 0 || busy !== null}
            title={chosen.length === 0 ? 'Choose a game to restore.' : 'Put the chosen games back into their save folders.'}
            onClick={() => {
              const sources = ticked.length > 0 ? ticked : accounts;
              if (sources.length === 1) {
                const cloud = sources[0];
                if (cloud) askRestore(cloud, chosen);
              } else {
                setPicking((on) => !on);
              }
            }}
            className="orbit-btn-solid"
          >
            {busy?.startsWith('down-') ? <LoaderCircle className="size-3.5 animate-spin" /> : <CloudDownload />}
            {busy?.startsWith('down-') ? 'Restoring' : restoreCount(chosen.length)}
          </button>
        </div>
        {picking && (ticked.length > 1 || (ticked.length === 0 && accounts.length > 1)) && (
          <div className="flex flex-wrap gap-2">
            {(ticked.length > 0 ? ticked : accounts).map((cloud) => (
              <button
                key={cloud.remote}
                type="button"
                disabled={busy !== null}
                onClick={() => askRestore(cloud, chosen)}
                className="orbit-btn-solid"
              >
                {cloudLabel(cloud, accounts)}
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-2">
          {accounts.map((account) => (
            <CloudCard
              key={account.remote}
              title={cloudLabel(account, accounts)}
              account={account}
              others={accounts.filter((item) => item.remote !== account.remote)}
              busy={busy}
              onIncluded={(on) => setIncluded(account.remote, on)}
              onFolder={(folder) => setFolder(account.remote, folder)}
              selected={chosen.length}
              onSend={() => void sendOne(account)}
              onRestore={() => askRestore(account, chosen)}
              onCopyFrom={(from) => void copyFrom(from, account)}
              fail={fail}
            />
          ))}
        </div>
      </section>

      {!isNative() && <p className="orbit-setnote">Cloud copies need the desktop app.</p>}
      {note && <p className="orbit-setnote">{note}</p>}
      {error && <p className="orbit-setproblem">{error}</p>}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          refresh();
        }}
        className="orbit-btn-solid"
      >
        <Cloud className="size-4" />
        Cloud
      </button>
      {open && (
        <Modal
          title="Cloud"
          subtitle="Tick the clouds. Games with a save folder are listed first."
          size="xl"
          onClose={() => setOpen(false)}
        >
          {controls}
        </Modal>
      )}
      {menu && menuGame && createPortal(
        <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} className="z-[70]" />,
        document.body,
      )}
      {restoreAsk && (
        <ConfirmDialog
          title={restoreCloudText(restoreAsk.games.map((game) => game.title), cloudLabel(restoreAsk.account, accounts)).title}
          description={restoreCloudText(restoreAsk.games.map((game) => game.title), cloudLabel(restoreAsk.account, accounts)).description}
          confirmLabel="Restore"
          onCancel={() => setRestoreAsk(null)}
          onConfirm={() => {
            const ask = restoreAsk;
            setRestoreAsk(null);
            void restoreChosen(ask.account, ask.games);
          }}
        />
      )}
    </>
  );
}
