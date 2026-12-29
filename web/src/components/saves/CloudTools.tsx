import { useEffect, useState } from 'react';
import { cloudFetch, cloudStatus, isNative } from '../../services/native';

/**
 * rclone lives with the backup settings, not on the cloud page.
 *
 * The cloud page only mentions it when a newer copy is out, or when it is
 * missing and the player needs to know where to get it.
 */
export function CloudTools() {
  const [ready, setReady] = useState<boolean | null>(null);
  const [placed, setPlaced] = useState(false);
  const [folder, setFolder] = useState('');
  const [version, setVersion] = useState('');
  const [update, setUpdate] = useState(false);
  const [latest, setLatest] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = (status: Awaited<ReturnType<typeof cloudStatus>>) => {
    setReady(status.ready);
    setPlaced(status.placed);
    setFolder(status.folder ?? '');
    setVersion(status.version);
    setUpdate(!!status.update);
    setLatest(status.latest ?? '');
  };

  useEffect(() => {
    if (!isNative()) {
      setReady(false);
      return;
    }
    void cloudStatus().then(apply).catch(() => setReady(false));
  }, []);

  const get = async (replace = false) => {
    setBusy(replace ? 'update' : 'fetch');
    setError(null);
    setNote(null);
    try {
      setNote(await cloudFetch(replace));
      apply(await cloudStatus());
    } catch (e) {
      setError(String(e).replace(/^Error:\s*/, ''));
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy('check');
    setError(null);
    setNote(null);
    try {
      const status = await cloudStatus();
      apply(status);
      setNote(
        !status.ready
          ? 'rclone is not here yet.'
          : status.update
            ? `A newer rclone is out${status.latest ? `: ${status.latest}` : ''}.`
            : 'rclone is up to date.',
      );
    } catch (e) {
      setError(String(e).replace(/^Error:\s*/, ''));
    } finally {
      setBusy(null);
    }
  };

  const where = ready === null
    ? 'Looking'
    : !ready
      ? 'Not here yet.'
      : placed
        ? `Orbit's rclone${version ? ` · ${version}` : ''}`
        : `rclone already on this PC${version ? ` · ${version}` : ''}`;

  return (
    <div className="space-y-3">
      <div>
        <p>rclone, which talks to the clouds</p>
        <p className="orbit-setnote">{where}</p>
      </div>
      {folder && <p className="orbit-setnote break-all">{folder}</p>}
      <div className="flex flex-wrap gap-2">
        {(ready === false || (ready && !placed)) && (
          <button
            type="button"
            disabled={!isNative() || busy !== null}
            onClick={() => void get(false)}
            className="orbit-btn-solid"
          >
            {busy === 'fetch' ? 'Getting rclone' : ready ? 'Keep a copy in Orbit' : 'Get rclone'}
          </button>
        )}
        <button
          type="button"
          disabled={!isNative() || busy !== null}
          onClick={() => void check()}
          className="orbit-btn-solid"
        >
          {busy === 'check' ? 'Checking' : 'Check for an update'}
        </button>
        {update && (
          <button
            type="button"
            disabled={!isNative() || busy !== null}
            onClick={() => void get(true)}
            title={latest ? `The current release is ${latest}` : 'A newer rclone is out'}
            className="orbit-btn-solid"
          >
            {busy === 'update' ? 'Updating' : 'Update rclone'}
          </button>
        )}
      </div>
      {note && <p className="orbit-setnote">{note}</p>}
      {error && <p className="orbit-setproblem">{error}</p>}
    </div>
  );
}
