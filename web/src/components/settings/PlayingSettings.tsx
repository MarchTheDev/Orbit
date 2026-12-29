import { Group, SelectRow, type SectionProps } from './parts';

export function PlayingSettings({ settings, setSettings }: SectionProps) {
  const { window: behaviour } = settings;
  const change = (patch: Partial<typeof behaviour>) => setSettings({ window: { ...behaviour, ...patch } });
  return (
    <Group title="Orbit's window">
      <SelectRow
        label="When a game starts"
        value={behaviour.onLaunch}
        onChange={(onLaunch) => change({ onLaunch })}
        options={[
          { value: 'nothing', label: 'Do nothing', hint: 'Orbit stays where it is.' },
          { value: 'minimize', label: 'Minimize', hint: 'Out of the way, still on the taskbar.' },
          { value: 'tray', label: 'Hide to the tray', hint: 'Off the taskbar too. Click the tray icon to bring it back.' },
          { value: 'close', label: 'Close Orbit', hint: 'Orbit is not running to see the game end, so this playtime is not counted. You can add it by hand later.' },
        ]}
      />
      <SelectRow
        label="When a game closes"
        value={behaviour.onClose}
        onChange={(onClose) => change({ onClose })}
        options={[
          { value: 'nothing', label: 'Do nothing', hint: 'Orbit stays as it was.' },
          { value: 'show', label: 'Bring Orbit back', hint: 'It comes to the front when the session ends.' },
          { value: 'quit', label: 'Close Orbit', hint: 'The session is saved first.' },
        ]}
      />
      <SelectRow
        label="When I press close"
        value={behaviour.onAppClose ?? 'quit'}
        onChange={(onAppClose) => change({ onAppClose })}
        options={[
          { value: 'quit', label: 'Close Orbit', hint: 'Playtime is saved, then Orbit exits.' },
          { value: 'tray', label: 'Hide to the tray', hint: 'Click the tray icon to bring it back. If there is no tray, Orbit closes.' },
        ]}
      />
    </Group>
  );
}
