import type { Game, LauncherId, Settings } from '../../types';
import { LAUNCHERS, NOT_SCANNABLE_NOTE, canScan, launcherOn } from '../../data/launchers';
import { isNative } from '../../services/native';
import { desktopOs } from '../../utils/platform';
import type { SetSettings } from '../settings/parts';
import { LauncherIcon } from '../ui/LauncherIcon';
import { PageHead } from '../ui/Page';
import { Switch } from '../ui/Switch';

/** Only these two leave a mark on a game that says where it came from. */
const KIND: Partial<Record<LauncherId, Game['launch']['kind']>> = { Steam: 'steam', Lutris: 'lutris' };

/**
 * Where games come in from.
 *
 * Each launcher is asked only when its button is pressed, or when Orbit opens
 * if its switch is on. A folder is only ever searched by hand.
 */
export function Launchers({
  games,
  settings,
  setSettings,
  onImport,
  onScanFolder,
  onAdd,
}: {
  games: Game[];
  settings: Settings;
  setSettings: SetSettings;
  onImport: (launcher: LauncherId) => void;
  onScanFolder: () => void;
  onAdd: () => void;
}) {
  const native = isNative();
  const onLaunch = settings.launcherScanOnLaunch ?? [];
  const checksItself = (id: LauncherId) => (id === 'Steam' ? settings.steamOnLaunch : onLaunch.includes(id));
  const setChecksItself = (id: LauncherId, on: boolean) => {
    if (id === 'Steam') setSettings({ steamOnLaunch: on });
    else setSettings({ launcherScanOnLaunch: on ? [...onLaunch.filter((item) => item !== id), id] : onLaunch.filter((item) => item !== id) });
  };
  const noteFor = (id: LauncherId) => {
    const kind = KIND[id];
    const count = kind ? games.filter((game) => game.launch.kind === kind).length : 0;
    return count > 0 ? `${count} ${count === 1 ? 'game' : 'games'} in Orbit` : null;
  };

  return (
    <div className="orbit-page">
      <PageHead title="Launchers" meta="Bring in the games you installed elsewhere. Orbit shows what it found before it adds anything." />
      <ul className="orbit-rows is-launchers">
        <li className="is-head" aria-hidden>
          <span />
          <small>Check when Orbit opens</small>
          <span />
        </li>
        {LAUNCHERS.filter((launcher) => launcherOn(launcher.id, desktopOs())).map((launcher) => {
          const scannable = canScan(launcher);
          return (
            <li key={launcher.id}>
              <div className="orbit-rows-main">
                <LauncherIcon launcher={launcher.id} className="size-6" />
                <div>
                  <strong>{launcher.id}</strong>
                  <small>{scannable ? noteFor(launcher.id) : NOT_SCANNABLE_NOTE}</small>
                </div>
              </div>
              <Switch
                label={`Check ${launcher.id} when Orbit opens`}
                checked={scannable && checksItself(launcher.id)}
                disabled={!native || !scannable}
                onChange={(on) => setChecksItself(launcher.id, on)}
              />
              <button type="button" className="orbit-btn-solid" disabled={!scannable} onClick={() => onImport(launcher.id)}>Find games</button>
            </li>
          );
        })}
      </ul>

      <section className="orbit-drive mt-11">
        <div className="orbit-section-head"><h2 className="orbit-title-2">Without a launcher</h2></div>
        <ul className="orbit-rows is-launchers">
          <li>
            <div className="orbit-rows-main"><div>
              <strong>A drive or folder</strong>
              <small>Orbit looks for games in it once, and never on its own.</small>
            </div></div>
            <span />
            <button type="button" className="orbit-btn-solid" disabled={!native} onClick={onScanFolder}>Find games</button>
          </li>
          <li>
            <div className="orbit-rows-main"><div>
              <strong>One game</strong>
              <small>Pick its program, or add a game you do not have yet.</small>
            </div></div>
            <span />
            <button type="button" className="orbit-btn-solid" onClick={onAdd}>Add a game</button>
          </li>
        </ul>
      </section>
      {!native && <p className="orbit-setnote mt-4">Finding games needs the desktop app.</p>}
    </div>
  );
}
