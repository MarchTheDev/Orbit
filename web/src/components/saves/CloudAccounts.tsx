import { useState } from 'react';
import type { Settings } from '../../types';
import { cloudAccounts, cloudForget, cloudLabel, savesWithClouds, type CloudAccount } from '../../services/native';

/**
 * Connected clouds, and nothing else.
 *
 * Signing in is above this. This is the list, and the way to disconnect one.
 */
export function CloudAccounts({
  settings,
  setSettings,
}: {
  settings: Settings;
  setSettings: (patch: Partial<Settings>) => void;
}) {
  const accounts = cloudAccounts(settings.saves);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const disconnect = async (account: CloudAccount) => {
    setBusy(account.remote);
    setError(null);
    try {
      if (!account.own) await cloudForget(account.remote);
      setSettings({
        saves: savesWithClouds(settings.saves, {
          clouds: accounts.filter((item) => item.remote !== account.remote),
        }),
      });
    } catch (e) {
      setError(String(e).replace(/^Error:\s*/, ''));
    } finally {
      setBusy(null);
    }
  };

  if (accounts.length === 0) {
    return <p className="text-sm text-muted">None yet.</p>;
  }

  return (
    <div>
      {accounts.map((account) => (
        <div key={account.remote} className="orbit-setrow">
          <div className="min-w-0">
            <p className="truncate">{cloudLabel(account, accounts)}</p>
            {account.own && <small>Already on this PC</small>}
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void disconnect(account)}
            className="orbit-btn-solid"
          >
            {busy === account.remote ? 'Disconnecting' : 'Disconnect'}
          </button>
        </div>
      ))}
      {error && <p className="orbit-setproblem">{error}</p>}
    </div>
  );
}
