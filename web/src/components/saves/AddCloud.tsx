import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import type { Settings } from '../../types';
import { openExternal } from '../../services/desktop';
import { cloudAccounts, cloudCancel, cloudConnect, cloudStatus, freshRemote, savesWithClouds, isNative } from '../../services/native';

const SERVICES = [
  { id: 'drive', label: 'Google Drive', kind: 'oauth' },
  { id: 'dropbox', label: 'Dropbox', kind: 'oauth' },
  { id: 'mega', label: 'MEGA', kind: 'account' },
  { id: 'protondrive', label: 'Proton Drive', kind: 'account' },
] as const;

const PROVIDER_LABEL: Record<string, string> = {
  drive: 'Google Drive',
  dropbox: 'Dropbox',
  mega: 'MEGA',
  protondrive: 'Proton Drive',
  ftp: 'FTP',
  sftp: 'SFTP',
  smb: 'SMB',
  webdav: 'WebDAV',
};

const SERVERS = [
  { id: 'ftp', label: 'FTP' },
  { id: 'sftp', label: 'SFTP' },
  { id: 'smb', label: 'SMB' },
  { id: 'webdav', label: 'WebDAV' },
] as const;

/**
 * Sign in to a cloud, or to a server. This lives in Settings so the cloud page
 * stays a list of clouds to tick.
 */
export function AddCloud({
  settings,
  setSettings,
}: {
  settings: Settings;
  setSettings: (patch: Partial<Settings>) => void;
}) {
  const accounts = cloudAccounts(settings.saves);
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [flight, setFlight] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [authOpened, setAuthOpened] = useState(true);
  const [server, setServer] = useState<(typeof SERVERS)[number]['id'] | null>(null);
  const [accountKind, setAccountKind] = useState<'mega' | 'protondrive' | null>(null);
  const [host, setHost] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [email, setEmail] = useState('');
  const [accountPass, setAccountPass] = useState('');
  const [code, setCode] = useState('');
  const [mailbox, setMailbox] = useState('');
  const pending = useRef<{ gen: number; name: string; provider: string; account?: string } | null>(null);
  const connectGen = useRef(0);
  const setSettingsRef = useRef(setSettings);
  setSettingsRef.current = setSettings;

  const updateSaves = (patch: (current: Settings) => Partial<Settings>) => {
    (setSettings as (patch: (current: Settings) => Partial<Settings>) => void)(patch);
  };

  useEffect(() => {
    if (!isNative()) {
      setReady(false);
      return;
    }
    void cloudStatus().then((status) => setReady(status.ready)).catch(() => setReady(false));
  }, []);

  useEffect(() => {
    if (!isNative()) return;
    let stop: (() => void) | undefined;
    void listen<{ url?: string; opened?: boolean; freeing?: boolean; note?: string; signedIn?: boolean; closed?: boolean } | string>('cloud-auth', (event) => {
      const payload = event.payload;
      if (payload && typeof payload !== 'string' && payload.closed) {
        connectGen.current += 1;
        pending.current = null;
        setBusy(null);
        setFlight(null);
        setNote(null);
        setAuthUrl(null);
        setError(null);
        return;
      }
      if (payload && typeof payload !== 'string' && payload.signedIn) {
        const item = pending.current;
        if (item && item.gen === connectGen.current) {
          (setSettingsRef.current as (patch: (current: Settings) => Partial<Settings>) => void)((current) => ({
            saves: savesWithClouds(current.saves, {
              clouds: [
                ...cloudAccounts(current.saves).filter((cloud) => cloud.remote !== item.name),
                { remote: item.name, provider: item.provider, own: false, on: true, account: item.account },
              ],
            }),
          }));
          // The cloud is in the list. Do not leave the button on Finishing while
          // the command is still returning.
          setNote(null);
          setBusy(null);
          setAuthUrl(null);
        }
        return;
      }
      if (payload && typeof payload !== 'string' && payload.note) {
        setNote(payload.note);
        return;
      }
      if (payload && typeof payload !== 'string' && payload.freeing) {
        setNote('Windows is holding the sign-in port. Allow the prompt. WSL or Docker may pause for a moment, then the browser opens.');
        return;
      }
      const link = typeof payload === 'string' ? payload : payload?.url;
      if (!link) return;
      setAuthUrl(link);
      setAuthOpened(typeof payload !== 'string' && payload.opened !== false);
    }).then((unlisten) => {
      stop = unlisten;
    }).catch(() => {});
    return () => stop?.();
  }, []);

  const fail = (e: unknown) => setError(String(e).replace(/^Error:\s*/, ''));

  const beginConnect = (name: string, provider: string, account?: string) => {
    const gen = connectGen.current + 1;
    connectGen.current = gen;
    pending.current = { gen, name, provider, account };
    return gen;
  };

  const dropConnect = (name: string, gen: number) => {
    if (connectGen.current === gen) connectGen.current += 1;
    pending.current = null;
    updateSaves((current) => ({
      saves: savesWithClouds(current.saves, {
        clouds: cloudAccounts(current.saves).filter((cloud) => cloud.remote !== name),
      }),
    }));
  };

  const cancelSignIn = () => {
    connectGen.current += 1;
    pending.current = null;
    setBusy(null);
    setFlight(null);
    setNote(null);
    setAuthUrl(null);
    setError(null);
    void cloudCancel();
  };

  const connect = async (provider: string) => {
    if (flight) return;
    setFlight(provider);
    setBusy(provider);
    setError(null);
    setNote(null);
    setAuthUrl(null);
    setAuthOpened(true);
    const used = new Set(accounts.map((item) => item.remote));
    let name = freshRemote();
    while (used.has(name)) name = freshRemote();
    const gen = beginConnect(name, PROVIDER_LABEL[provider] ?? provider);
    try {
      const label = await cloudConnect(provider, {
        host,
        user,
        password,
        url,
        name,
      });
      setPassword('');
      updateSaves((current) => ({
        saves: savesWithClouds(current.saves, {
          clouds: [
            ...cloudAccounts(current.saves).filter((cloud) => cloud.remote !== name),
            { remote: name, provider: label, own: false, on: true },
          ],
        }),
      }));
      setNote(`Connected to ${label}.`);
      setServer(null);
    } catch (e) {
      const message = String(e).replace(/^Error:\s*/, '');
      if (message.includes('sign-in-closed') || connectGen.current !== gen) {
        setBusy(null);
        setFlight(null);
        setNote(null);
        setError(null);
        return;
      }
      dropConnect(name, gen);
      fail(e);
    } finally {
      if (connectGen.current === gen) {
        if (pending.current?.gen === gen) pending.current = null;
        setBusy(null);
        setFlight(null);
      }
    }
  };

  const connectAccount = async (provider: 'mega' | 'protondrive') => {
    setBusy(provider);
    setError(null);
    setNote(null);
    const used = new Set(accounts.map((item) => item.remote));
    let name = freshRemote();
    while (used.has(name)) name = freshRemote();
    const address = email.trim();
    const gen = beginConnect(name, PROVIDER_LABEL[provider] ?? provider, address);
    try {
      const label = await cloudConnect(provider, {
        user: address,
        password: accountPass,
        code,
        mailbox: provider === 'protondrive' ? mailbox : undefined,
        name,
      });
      setAccountPass('');
      setCode('');
      setMailbox('');
      updateSaves((current) => ({
        saves: savesWithClouds(current.saves, {
          clouds: [
            ...cloudAccounts(current.saves).filter((cloud) => cloud.remote !== name),
            { remote: name, provider: label, own: false, on: true, account: address },
          ],
        }),
      }));
      setNote(`Connected to ${label}.`);
      setAccountKind(null);
    } catch (e) {
      dropConnect(name, gen);
      fail(e);
    } finally {
      if (pending.current?.gen === gen) pending.current = null;
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      {!ready && isNative() && <p className="orbit-setnote">rclone is not here yet. Get it below.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SERVICES.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={!isNative() || !ready || (busy !== null && !(busy === item.id && item.kind === 'oauth')) || (flight === item.id && busy !== item.id)}
            onClick={() => {
              if (busy === item.id && item.kind === 'oauth') {
                cancelSignIn();
                return;
              }
              if (item.kind === 'account') {
                setServer(null);
                setAccountKind(accountKind === item.id ? null : item.id);
                return;
              }
              setAccountKind(null);
              setServer(null);
              void connect(item.id);
            }}
            aria-pressed={accountKind === item.id}
            className="orbit-choice"
          >
            {busy === item.id && item.kind === 'oauth' ? 'Cancel' : item.label}
          </button>
        ))}
      </div>
      {(busy === 'drive' || busy === 'dropbox') && (
        <p className="orbit-setnote">The sign-in page is a tab in your browser. Press Cancel if you close it.</p>
      )}
      {accountKind && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm text-muted">Email</span>
            <input className="orbit-input w-full" value={email} onChange={(e) => setEmail(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm text-muted">Password</span>
            <input className="orbit-input w-full" type="password" value={accountPass} onChange={(e) => setAccountPass(e.target.value)} autoComplete="new-password" />
          </label>
          <label className={accountKind === 'protondrive' ? '' : 'sm:col-span-2'}>
            <span className="mb-1 block text-sm text-muted">Two-factor code, if this account asks for one</span>
            <input className="orbit-input w-full" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} autoComplete="one-time-code" />
          </label>
          {accountKind === 'protondrive' && (
            <label>
              <span className="mb-1 block text-sm text-muted">Mailbox password, if this account has one</span>
              <input className="orbit-input w-full" type="password" value={mailbox} onChange={(e) => setMailbox(e.target.value)} autoComplete="new-password" />
            </label>
          )}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void connectAccount(accountKind)}
            className="orbit-btn-solid"
          >
            {busy === accountKind ? 'Connecting' : 'Connect'}
          </button>
        </div>
      )}
      <div className="space-y-2">
        <p className="orbit-setnote">Or a server of your own</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {SERVERS.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={!isNative() || !ready || busy !== null}
              onClick={() => {
                setAccountKind(null);
                setServer(server === item.id ? null : item.id);
              }}
              aria-pressed={server === item.id}
              className="orbit-choice"
            >
              {item.id === 'smb' ? 'Shared folder' : item.label}
            </button>
          ))}
        </div>
        {server && (
          <div className="grid gap-2 sm:grid-cols-2">
            {server === 'webdav' ? (
              <label className="sm:col-span-2">
                <span className="mb-1 block text-sm text-muted">Address</span>
                <input className="orbit-input w-full" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://cloud.example/remote.php/dav/files/you/" spellCheck={false} />
              </label>
            ) : (
              <label className="sm:col-span-2">
                <span className="mb-1 block text-sm text-muted">Host</span>
                <input className="orbit-input w-full" value={host} onChange={(e) => setHost(e.target.value)} placeholder="host" spellCheck={false} />
              </label>
            )}
            <label>
              <span className="mb-1 block text-sm text-muted">User</span>
              <input className="orbit-input w-full" value={user} onChange={(e) => setUser(e.target.value)} spellCheck={false} />
            </label>
            <label>
              <span className="mb-1 block text-sm text-muted">Password</span>
              <input className="orbit-input w-full" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void connect(server)}
              className="orbit-btn-solid"
            >
              {busy === server ? 'Connecting' : 'Connect'}
            </button>
          </div>
        )}
      </div>
      {authUrl && !authOpened && (
        <p className="orbit-setnote">
          The sign-in page should be open. If it is not,{' '}
          <button type="button" onClick={() => void openExternal(authUrl)} className="text-fg underline-offset-2 hover:underline">
            open it
          </button>
          .
        </p>
      )}
      {note && <p className="orbit-setnote">{note}</p>}
      {error && <p className="orbit-setproblem">{error}</p>}
    </div>
  );
}
