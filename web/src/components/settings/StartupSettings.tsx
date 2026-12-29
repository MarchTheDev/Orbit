import { useState } from 'react';
import { isNative, setExeContextMenu, setLaunchOnStartup } from '../../services/native';
import { desktopOs } from '../../utils/platform';
import { Group, Problem, SwitchRow, messageOf, type SectionProps } from './parts';

export function StartupSettings({ settings, setSettings }: SectionProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const native = isNative();
  const os = desktopOs();

  /** The system is asked first, so the switch never claims something it refused. */
  const ask = async (change: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      done();
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group title="Opening Orbit">
      <SwitchRow label="Opening animation" hint="A short one, once each time Orbit opens." checked={settings.startupAnimation !== false} onChange={(startupAnimation) => setSettings({ startupAnimation })} />
      <SwitchRow
        label="Start Orbit when I sign in"
        hint={native ? undefined : 'Needs the desktop app.'}
        checked={settings.launchOnStartup === true}
        disabled={!native || busy}
        onChange={(launchOnStartup) => void ask(() => setLaunchOnStartup(launchOnStartup), () => setSettings({ launchOnStartup }))}
      />
      <SwitchRow
        label="Start hidden"
        hint="Waits in the tray until you open it."
        checked={settings.launchOnStartupBackground === true}
        disabled={!native || busy || settings.launchOnStartup !== true}
        onChange={(launchOnStartupBackground) => setSettings({ launchOnStartupBackground })}
      />
      {(os === 'windows' || os === 'linux') && (
        <SwitchRow
          label="Open in Orbit"
          hint={`Adds a line to the right-click menu in ${os === 'windows' ? 'Explorer' : 'your file manager'}.`}
          checked={settings.openExeInOrbit !== false}
          disabled={busy}
          onChange={(openExeInOrbit) => void ask(() => setExeContextMenu(openExeInOrbit), () => setSettings({ openExeInOrbit }))}
        />
      )}
      <Problem>{problem}</Problem>
    </Group>
  );
}
