import { useState } from 'react';
import { ask } from '@tauri-apps/plugin-dialog';
import type { Settings } from '../../types';
import { pickFile, pickSaveFile } from '../../services/desktop';
import {
  exportCopy,
  importCopy,
  isNative,
  previewCopy,
  setExeContextMenu,
  setLaunchOnStartup,
  type CopyPreview,
  type CopyResult,
} from '../../services/native';
import { Switch } from '../ui/Switch';
import { Problem, Row, messageOf } from './parts';

/**
 * A file the player keeps. Settings always. Journal and sessions only if asked.
 *
 * The library of games is not in the file. A row comes back only when a game
 * already here matches it, by id and then by title.
 */
export function CopySettings({
  settings,
  replaceSettings,
  onLibraryChanged,
}: {
  settings: Settings;
  replaceSettings: (settings: Partial<Settings>) => void;
  onLibraryChanged?: () => void;
}) {
  const native = isNative();
  const [journal, setJournal] = useState(false);
  const [sessions, setSessions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ path: string; file: CopyPreview } | null>(null);
  const [bringSettings, setBringSettings] = useState(true);
  const [bringJournal, setBringJournal] = useState(false);
  const [bringSessions, setBringSessions] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    setNotice(null);
    const path = await pickSaveFile('Save an Orbit file', 'Orbit-copy.json', ['json']);
    if (!path) return;
    setBusy(true);
    try {
      const info = await exportCopy(path, settings, journal, sessions);
      const clouds = info.clouds ?? 0;
      const parts = [clouds > 0 ? `Saved. Settings are in the file, including ${count(clouds, 'signed-in cloud')}.` : 'Saved. Settings are in the file.'];
      if (journal) parts.push(`${count(info.playthroughs, 'playthrough')} and ${count(info.logs, 'journal entry', 'journal entries')}.`);
      else parts.push('Journal was left out.');
      if (sessions) parts.push(`${count(info.sessions, 'session')}.`);
      else parts.push('Sessions were left out.');
      setNotice(parts.join(' '));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  const choose = async () => {
    setError(null);
    setNotice(null);
    const path = await pickFile('Choose an Orbit file', ['json']);
    if (!path) return;
    setBusy(true);
    try {
      const file = await previewCopy(path);
      setPreview({ path, file });
      setBringSettings(file.hasSettings);
      setBringJournal(journal && file.playthroughs + file.logs > 0);
      setBringSessions(sessions && file.sessions > 0);
    } catch (reason) {
      setPreview(null);
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  const bringIn = async () => {
    if (!preview) return;
    if (!bringSettings && !bringJournal && !bringSessions) {
      setError('Turn on what to bring in.');
      return;
    }
    if (bringSettings) {
      const ok = await ask(
        'Replace this computer’s global settings with the ones in the file? That includes themes, folders, overlay preferences, shortcuts, saved keys, and signed-in clouds. Game records and per-game settings are not included.',
        { title: 'Orbit', kind: 'warning' },
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await importCopy(preview.path, bringJournal, bringSessions, bringSettings);
      if (bringSettings && result.settings) {
        const imported = result.settings as Partial<Settings>;
        replaceSettings(imported);
        if (typeof imported.launchOnStartup === 'boolean') {
          await setLaunchOnStartup(imported.launchOnStartup).catch(() => undefined);
        }
        if (typeof imported.openExeInOrbit === 'boolean') {
          await setExeContextMenu(imported.openExeInOrbit).catch(() => undefined);
        }
      }
      if (bringJournal || bringSessions) {
        onLibraryChanged?.();
        window.dispatchEvent(new Event('orbit-imported'));
      }
      setNotice(describe(result, bringSettings));
      setPreview(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };

  const have = preview?.file;
  return (
    <>
      <Row label="Save a file" hint="Settings are always in it, with your keys and signed-in clouds, so keep it somewhere you trust. Games and save files are not.">
        <label className="orbit-setcheck">Journal <Switch label="Put the Journal in the file" checked={journal} disabled={!native || busy} onChange={setJournal} /></label>
        <label className="orbit-setcheck">Sessions <Switch label="Put sessions in the file" checked={sessions} disabled={!native || busy} onChange={setSessions} /></label>
        <button type="button" className="orbit-btn-solid" disabled={!native || busy} onClick={() => void save()}>Save</button>
      </Row>
      <Row label="Bring a file in" hint={have ? describePreview(have) : 'Entries go to the games already here. Notes you wrote are kept.'}>
        <button type="button" className="orbit-btn-solid" disabled={!native || busy} onClick={() => void choose()}>Choose a file</button>
      </Row>
      {have && (
        <div className="orbit-setinset">
          <Row label="Replace my settings"><Switch label="Replace my settings" checked={bringSettings} disabled={!have.hasSettings || busy} onChange={setBringSettings} /></Row>
          <Row label="Bring in the Journal"><Switch label="Bring in the Journal" checked={bringJournal} disabled={have.playthroughs + have.logs === 0 || busy} onChange={setBringJournal} /></Row>
          <Row label="Bring in sessions"><Switch label="Bring in sessions" checked={bringSessions} disabled={have.sessions === 0 || busy} onChange={setBringSessions} /></Row>
          <div className="orbit-setrow-control">
            <button type="button" className="orbit-btn-plain" disabled={busy} onClick={() => setPreview(null)}>Cancel</button>
            <button type="button" className="orbit-btn-solid" disabled={busy} onClick={() => void bringIn()}>Bring it in</button>
          </div>
        </div>
      )}
      <Problem>{error}</Problem>
      {notice && <p className="orbit-setnote" role="status">{notice}</p>}
    </>
  );
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function describePreview(file: CopyPreview): string {
  const clouds = file.clouds ?? 0;
  const settingsLine = file.hasSettings
    ? clouds > 0
      ? `Settings are in this file, with ${count(clouds, 'signed-in cloud')}.`
      : 'Settings are in this file.'
    : 'Settings are not in this file.';
  const when = file.exportedAt ? ` Saved ${file.exportedAt.slice(0, 10)}.` : '';
  const newer = file.version > 1 ? ' This copy is from a newer Orbit. What this version understands can still come in.' : '';
  return `${settingsLine} ${count(file.playthroughs, 'playthrough')}, ${count(file.logs, 'journal entry', 'journal entries')}, ${count(file.sessions, 'session')}.${when}${newer}`;
}

function describe(result: CopyResult, settings: boolean): string {
  const parts: string[] = [];
  if (settings && result.settings) {
    parts.push(result.cloudsRestored ? 'Settings on this computer were replaced, including signed-in clouds.' : 'Settings on this computer were replaced.');
    const file = (result.settings as { sound?: { file?: string | null } }).sound?.file;
    if (file) parts.push('A music file from another computer plays only if that file is on this one too. Otherwise the default chord is used.');
  }
  if (result.playthroughsAdded) parts.push(`${count(result.playthroughsAdded, 'playthrough')} added.`);
  if (result.notesFilled) parts.push(`${count(result.notesFilled, 'empty note')} filled.`);
  if (result.logsAdded) parts.push(`${count(result.logsAdded, 'journal entry', 'journal entries')} added.`);
  if (result.sessionsAdded) parts.push(`${count(result.sessionsAdded, 'session')} added.`);
  if (result.unmatchedCount) {
    const names = result.unmatched.length ? `: ${result.unmatched.join(', ')}` : '';
    parts.push(`${count(result.unmatchedCount, 'game')} in the file ${result.unmatchedCount === 1 ? 'is' : 'are'} not in this library, so those rows were left out${names}.`);
  }
  if (parts.length === 0) parts.push('Nothing new to bring in. What was already here was left as it was.');
  return parts.join(' ');
}
