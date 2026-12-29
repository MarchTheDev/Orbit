import { cloudAutoOn, savesWithClouds } from '../../services/native';
import { AddCloud } from '../saves/AddCloud';
import { CloudAccounts } from '../saves/CloudAccounts';
import { CloudTools } from '../saves/CloudTools';
import { Group, SwitchRow, type SectionProps } from './parts';

export function BackupSettings({ settings, setSettings }: SectionProps) {
  return (
    <>
      <Group title="Save backups" note="Choose which games are backed up on the Saves page.">
        <SwitchRow
          label="Send backups to the cloud"
          hint="Every backup also goes to the clouds you ticked."
          checked={cloudAutoOn(settings.saves)}
          onChange={(cloudAuto) => setSettings((current) => ({ saves: savesWithClouds(current.saves, { cloudAuto }) }))}
        />
      </Group>
      <Group title="Connected clouds" find>
        <CloudAccounts settings={settings} setSettings={setSettings} />
      </Group>
      <Group title="Add a cloud" find note="Google Drive and Dropbox open a sign-in page in your browser. MEGA and Proton Drive use your email and password.">
        <AddCloud settings={settings} setSettings={setSettings} />
      </Group>
      <Group title="rclone" find note="The free program Orbit uses to talk to a cloud.">
        <CloudTools />
      </Group>
    </>
  );
}
