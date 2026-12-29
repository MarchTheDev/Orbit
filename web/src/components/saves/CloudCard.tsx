import { useEffect, useState } from 'react';
import { CloudDownload, CloudUpload, ExternalLink, LoaderCircle } from 'lucide-react';
import { openExternal } from '../../services/desktop';
import { CheckboxBox } from '../ui/Checkbox';
import { cloudLabel, cloudMove, cloudPage, isNative, type CloudAccount } from '../../services/native';

/** What a restore button says for this many games. */
export function restoreCount(count: number): string {
  if (count <= 0) return 'Restore';
  if (count === 1) return 'Restore 1 game';
  return `Restore ${count} games`;
}

/** One signed-in cloud: its folder, and what can be sent or brought back. */
export function CloudCard({
  title,
  account,
  others,
  busy,
  selected,
  onIncluded,
  onFolder,
  onSend,
  onRestore,
  onCopyFrom,
  fail,
}: {
  title: string;
  account: CloudAccount;
  others: CloudAccount[];
  busy: string | null;
  selected: number;
  onIncluded: (on: boolean) => void;
  onFolder: (folder: string | undefined) => void;
  onSend: () => void;
  onRestore: () => void;
  onCopyFrom: (from: CloudAccount) => void;
  fail: (e: unknown) => void;
}) {
  const [page, setPage] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [path, setPath] = useState(account.folder ?? '');
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    setPath(account.folder ?? '');
  }, [account.folder, account.remote]);

  useEffect(() => {
    if (!isNative()) return;
    let live = true;
    void cloudPage(account.remote, account.own, account.provider)
      .then((url) => {
        if (live) setPage(url);
      })
      .catch(() => {
        if (live) setPage(null);
      });
    return () => {
      live = false;
    };
  }, [account.remote, account.own, account.provider]);

  const move = async () => {
    setMoving(true);
    try {
      const from = account.folder?.trim() || 'Orbit';
      const to = path.trim() || 'Orbit';
      await cloudMove(account.remote, account.own, from, to);
      onFolder(to === 'Orbit' ? undefined : to);
    } catch (e) {
      fail(e);
    } finally {
      setMoving(false);
    }
  };

  const marked = account.on !== false;

  return (
    <div className="orbit-cloudcard">
      <div className="flex items-start justify-between gap-2">
        <label className="flex min-w-0 cursor-pointer items-center gap-2">
          <CheckboxBox checked={marked} onChange={onIncluded} />
          <span className="truncate text-sm font-semibold">{title}</span>
        </label>
        {page && (
          <button
            type="button"
            onClick={() => void openExternal(page)}
            className="orbit-btn-solid"
          >
            <ExternalLink />
            Open {account.provider || 'cloud'}
          </button>
        )}
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-muted">Folder on this cloud</span>
        <div className="flex gap-2">
          <input
            className="orbit-input w-full"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="Orbit"
            spellCheck={false}
          />
          <button
            type="button"
            disabled={busy !== null || moving || (path.trim() || 'Orbit') === (account.folder?.trim() || 'Orbit')}
            onClick={() => void move()}
            className="orbit-btn-solid"
          >
            {moving ? 'Moving' : 'Move'}
          </button>
        </div>
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null || selected === 0}
          title={selected === 0 ? 'Choose a game first.' : undefined}
          onClick={onSend}
          className="orbit-btn-solid"
        >
          {busy === `send-${account.remote}` ? <LoaderCircle className="size-3.5 animate-spin" /> : <CloudUpload />}
          {selected === 1 ? 'Send 1 game' : selected > 1 ? `Send ${selected} games` : 'Send'}
        </button>
        <button
          type="button"
          disabled={busy !== null || selected === 0}
          title={selected === 0 ? 'Choose a game to restore.' : 'Put the chosen games back into their save folders.'}
          onClick={onRestore}
          className="orbit-btn-solid"
        >
          {busy === `down-${account.remote}` ? <LoaderCircle className="size-3.5 animate-spin" /> : <CloudDownload />}
          {busy === `down-${account.remote}` ? 'Restoring' : restoreCount(selected)}
        </button>
        {others.length > 0 && (
          <button
            type="button"
            onClick={() => setCopying((on) => !on)}
            className="orbit-btn-solid"
          >
            Copy from another cloud
          </button>
        )}
      </div>
      {copying && (
        <div className="flex flex-wrap gap-2">
          {others.map((other) => (
            <button
              key={other.remote}
              type="button"
              disabled={busy !== null}
              onClick={() => onCopyFrom(other)}
              className="orbit-btn-solid"
            >
              {busy === `copy-${account.remote}` ? 'Copying' : cloudLabel(other, [account, ...others])}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
