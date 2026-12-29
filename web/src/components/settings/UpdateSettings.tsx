import { useState } from 'react';
import { APP_VERSION } from '../../version';
import { RELEASES_URL, checkForUpdate, installUpdate, type InstallStep, type ReleaseInfo } from '../../services/updates';
import { openExternal } from '../../services/desktop';
import { Group, Row, SwitchRow, messageOf, type SectionProps } from './parts';

export interface UpdateOffer {
  /** The newer release the app already knows about. */
  update: ReleaseInfo | null;
  onFoundUpdate: (info: ReleaseInfo | null) => void;
}

export function UpdateSettings({ settings, setSettings, update, onFoundUpdate }: SectionProps & UpdateOffer) {
  const [checking, setChecking] = useState(false);
  const [step, setStep] = useState<InstallStep | null>(null);
  const [note, setNote] = useState('');

  const check = async () => {
    setChecking(true);
    setNote('');
    try {
      const found = await checkForUpdate(undefined, settings.updatePrerelease === true);
      onFoundUpdate(found);
      if (!found) setNote('This is the newest version.');
    } finally {
      setChecking(false);
    }
  };

  const install = async () => {
    if (!update) return;
    setNote('');
    try {
      setNote((await installUpdate(update, setStep)) ?? 'The installer is open. If it asks you to close Orbit, say yes and start Orbit again afterwards.');
    } catch (reason) {
      setNote(`That did not work: ${messageOf(reason)}`);
    } finally {
      setStep(null);
    }
  };

  const label = step === 'downloading' ? 'Downloading' : step === 'opening' ? 'Opening' : `Install ${update?.version ?? ''}`;
  return (
    <Group title="Updates">
      <Row label={`Orbit ${APP_VERSION}`} hint={note || (update ? `Version ${update.version} is ready to install.` : undefined)}>
        <button type="button" className="orbit-btn-plain" onClick={() => void openExternal(update?.url ?? RELEASES_URL)}>Release notes</button>
        <button type="button" className="orbit-btn-solid" disabled={checking} onClick={() => void check()}>{checking ? 'Checking' : 'Check now'}</button>
        {update && <button type="button" className="orbit-play is-small" disabled={step !== null} onClick={() => void install()}>{label}</button>}
      </Row>
      <SwitchRow label="Check when Orbit opens" checked={settings.updateCheck !== false} onChange={(updateCheck) => setSettings({ updateCheck })} />
      <SwitchRow label="Include test versions" hint="Newer, and more likely to break." checked={settings.updatePrerelease === true} onChange={(updatePrerelease) => setSettings({ updatePrerelease })} />
    </Group>
  );
}
