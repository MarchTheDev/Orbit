import { useEffect, useState } from 'react';
import type { Settings } from '../../types';
import { cacheClear, isNative, logsDir, logsTail, revealInExplorer } from '../../services/native';
import { useDataFolder } from '../../hooks/useDataFolder';
import { fmtBytes } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CopySettings } from './CopySettings';
import { Group, Row, messageOf, type SectionProps } from './parts';

export interface DataActions {
  replaceSettings: (settings: Partial<Settings>) => void;
  onLibraryChanged?: () => void;
  onClearLibrary: () => void;
  onReset: () => void;
}

/** The last lines of the newest log. */
function LogTail() {
  const [path, setPath] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const read = () => void Promise.all([logsDir(), logsTail(160)]).then(([dir, tail]) => {
    setPath(dir);
    setLines(tail);
  });
  useEffect(read, []);
  const text = lines.join('\n');
  return (
    <>
      <Row label="Log" hint={path ?? 'The desktop app writes one as it runs.'}>
        <button type="button" className="orbit-btn-plain" onClick={read}>Read again</button>
        <button type="button" className="orbit-btn-plain" disabled={!text} onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
        <button type="button" className="orbit-btn-solid" disabled={!path} onClick={() => path && void revealInExplorer(path)}>Open folder</button>
      </Row>
      {text && <pre className="orbit-logtail" tabIndex={0} aria-label="The newest log, last lines">{text}</pre>}
    </>
  );
}

const ASK = {
  reset: {
    title: 'Reset everything?',
    description: 'Every game, session and note is deleted from Orbit, and the settings go back to how they first were. The games themselves stay installed.',
    confirmLabel: 'Reset everything',
  },
  games: {
    title: 'Delete every game from Orbit?',
    description: 'Games and sessions are deleted from Orbit. Your settings are kept, and the games themselves stay installed.',
    confirmLabel: 'Delete games',
  },
} as const;

export function DataSettings({ settings, replaceSettings, onLibraryChanged, onClearLibrary, onReset }: Omit<SectionProps, 'setSettings'> & DataActions) {
  const { folder, measuring, measure } = useDataFolder();
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState<keyof typeof ASK | null>(null);

  const clear = async () => {
    try {
      const freed = await cacheClear();
      setNote(freed > 0 ? `Freed ${fmtBytes(freed)}.` : 'It was already empty.');
      await measure();
    } catch (reason) {
      setNote(messageOf(reason));
    }
  };

  return (
    <>
      <Group title="Save or bring in a file" find note="A copy of your settings, and your Journal and sessions if you want them.">
        <CopySettings settings={settings} replaceSettings={replaceSettings} onLibraryChanged={onLibraryChanged} />
      </Group>
      <Group title="On this PC">
        <Row
          label="Data folder"
          hint={folder ? `${folder.path}, ${fmtBytes(folder.size)}${folder.portable ? '. A portable copy: move the folder and everything moves with it.' : ''}` : isNative() ? 'Reading' : 'Lives on your PC, in the desktop app.'}
        >
          <button type="button" className="orbit-btn-plain" disabled={measuring || !folder} onClick={() => void measure()}>Measure again</button>
          <button type="button" className="orbit-btn-solid" disabled={!folder} onClick={() => folder && void revealInExplorer(folder.path)}>Open folder</button>
        </Row>
        <Row label="Replay cache" hint={note || `${folder ? `${fmtBytes(folder.cache)} now. ` : ''}Only holds the last seconds of a running game, so it is safe to clear between games.`}>
          <button type="button" className="orbit-btn-solid" disabled={measuring || !folder} onClick={() => void clear()}>Clear</button>
        </Row>
        <LogTail />
      </Group>
      <Group title="Start over" find note="Your installed games are never touched.">
        <Row label="Delete every game and session" hint="Settings are kept.">
          <button type="button" className="orbit-btn-solid is-danger" onClick={() => setAsking('games')}>Delete games</button>
        </Row>
        <Row label="Reset everything" hint="Games, sessions, notes and settings.">
          <button type="button" className="orbit-btn-solid is-danger" onClick={() => setAsking('reset')}>Reset</button>
        </Row>
      </Group>
      {asking && (
        <ConfirmDialog
          {...ASK[asking]}
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            if (asking === 'reset') onReset();
            else onClearLibrary();
          }}
        />
      )}
    </>
  );
}
