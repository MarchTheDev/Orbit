import { useState } from 'react';
import type { Settings } from '../../types';
import { pickFile } from '../../services/desktop';
import { isNative, rememberMusic } from '../../services/native';
import { baseName } from '../../utils/paths';
import { Group, Problem, RangeRow, Row, SwitchRow, messageOf, type SectionProps } from './parts';

type Sound = NonNullable<Settings['sound']>;

export function SoundSettings({ settings, setSettings }: SectionProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const native = isNative();
  const sound: Sound = {
    enabled: settings.sound?.enabled !== false,
    volume: settings.sound?.volume ?? 0.35,
    unfocused: settings.sound?.unfocused === true,
    file: settings.sound?.file ?? null,
  };
  const change = (patch: Partial<Sound>) => setSettings({ sound: { ...sound, ...patch } });

  const choose = async () => {
    setProblem(null);
    const picked = await pickFile('Choose music', ['mp3', 'ogg', 'oga', 'wav', 'flac', 'm4a', 'aac', 'opus']);
    if (!picked) return;
    setBusy(true);
    try {
      change({ file: await rememberMusic(picked), enabled: true });
    } catch (reason) {
      setProblem(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group title="Music while you browse">
      <SwitchRow label="Background music" hint="A quiet chord, or a file of your own." checked={sound.enabled} onChange={(enabled) => change({ enabled })} />
      <RangeRow label="Volume" value={Math.round(sound.volume * 100)} unit="%" disabled={!sound.enabled} onChange={(volume) => change({ enabled: true, volume: volume / 100 })} />
      <SwitchRow label="Keep playing in the background" hint="Carries on when another window is in front." checked={sound.unfocused} onChange={(unfocused) => change({ unfocused })} />
      <Row label="Your own music" hint={sound.file ? baseName(sound.file) : native ? 'ogg, wav and flac are the surest to play.' : 'Choosing a file needs the desktop app.'}>
        {sound.file && (
          <button type="button" className="orbit-btn-plain" disabled={busy} onClick={() => { setProblem(null); change({ file: null }); }}>Use the chord</button>
        )}
        <button type="button" className="orbit-btn-solid" disabled={!native || busy} onClick={() => void choose()}>Choose a file</button>
      </Row>
      <Problem>{problem}</Problem>
      <SwitchRow label="Music button in the sidebar" checked={settings.topbarMusic !== false} onChange={(topbarMusic) => setSettings({ topbarMusic })} />
      <SwitchRow label="Music visualizer" hint="Small bars that move with the music." checked={settings.musicBars !== false} onChange={(musicBars) => setSettings({ musicBars })} />
    </Group>
  );
}
