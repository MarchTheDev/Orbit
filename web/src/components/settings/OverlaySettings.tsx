import { useEffect, useState } from 'react';
import { emit } from '@tauri-apps/api/event';
import { X } from 'lucide-react';
import { OVERLAY_BOXES, type OverlayBoxId, type Settings } from '../../types';
import {
  clampOverlaySeconds,
  isNative,
  overlayCaptureDirs,
  overlayFps,
  overlayLengths,
  overlayOpenKind,
  overlayQuality,
  type CaptureDirs,
} from '../../services/native';
import { pickFolder } from '../../services/desktop';
import { playShutter } from '../../services/shutter';
import { desktopOs } from '../../utils/platform';
import { Group, Problem, RangeRow, Row, SwitchRow, messageOf, type SectionProps } from './parts';
import { ShortcutEditor } from './ShortcutEditor';

type Overlay = NonNullable<Settings['overlay']>;

const BUILT_IN_LENGTHS = [30, 45, 60];
const QUALITIES = [
  { value: '720p', label: '720p' },
  { value: '1080p', label: '1080p' },
  { value: '1440p', label: '1440p' },
  { value: '4k', label: '4K' },
] as const;
const LOOK = [
  { key: 'opacity', label: 'Solidity', min: 30, max: 100, step: 5, unit: '%', standard: 88, hint: 'Lower lets more of the game show through the text.' },
  { key: 'blur', label: 'Blur behind', min: 0, max: 40, step: 1, unit: ' px', standard: 0, hint: 'Costs a little speed, so keep it low on a laptop.' },
  { key: 'corners', label: 'Round corners', min: 0, max: 100, step: 5, unit: '', standard: 55, hint: undefined },
] as const;
const FOLDERS = [
  { kind: 'screenshots', label: 'Screenshots', setting: 'screenshotDirectory' },
  { kind: 'recordings', label: 'Recordings', setting: 'recordingDirectory' },
  { kind: 'replays', label: 'Replays', setting: 'replayDirectory' },
] as const;

/** The overlay as it is saved, with an answer for everything left out. */
function useOverlay({ settings, setSettings }: SectionProps) {
  const saved = settings.overlay;
  const overlay = {
    ...saved,
    enabled: saved?.enabled !== false,
    replay: saved?.replay !== false,
    seconds: clampOverlaySeconds(saved?.seconds),
    lengths: saved?.lengths ?? [],
    quality: overlayQuality(saved?.quality),
    fps: overlayFps(saved?.fps),
    shutter: saved?.shutter !== false,
    shutterVolume: saved?.shutterVolume ?? 40,
    ffmpeg: saved?.ffmpeg ?? '',
    hidden: saved?.hidden ?? [],
  };
  const setOverlay = (patch: Partial<Overlay>) => setSettings({ overlay: { ...overlay, ...patch } });
  return { overlay, setOverlay };
}

type OverlayState = ReturnType<typeof useOverlay>;

function Recording({ overlay, setOverlay }: OverlayState) {
  const [draft, setDraft] = useState('90');
  const lengths = overlayLengths(overlay.lengths);
  const extras = overlay.lengths.map((item) => clampOverlaySeconds(item)).filter((item) => !BUILT_IN_LENGTHS.includes(item));
  const add = () => {
    if (!Number.isFinite(Number(draft))) return;
    const seconds = clampOverlaySeconds(Number(draft));
    if (lengths.includes(seconds)) setOverlay({ seconds });
    else setOverlay({ lengths: [...extras, seconds].sort((a, b) => a - b), seconds });
  };
  return (
    <Group title="Recording" note="Recordings and replays use system-output audio when available; the microphone is not captured.">
      <SwitchRow label="Keep the last seconds" hint="Lets you save a moment after it happened." checked={overlay.replay} onChange={(replay) => setOverlay({ replay })} />
      <Row label="Replay lengths" hint="Pick how much a replay saves, or add a length from 5 seconds to 5 minutes." stacked>
        <div className="orbit-setchips">
          {lengths.map((length) => (
            <span key={length}>
              <button type="button" aria-pressed={overlay.seconds === length} onClick={() => setOverlay({ seconds: length })}>{length} s</button>
              {extras.includes(length) && (
                <button
                  type="button"
                  aria-label={`Remove ${length} seconds`}
                  onClick={() => setOverlay({ lengths: extras.filter((item) => item !== length), seconds: overlay.seconds === length ? 30 : overlay.seconds })}
                >
                  <X />
                </button>
              )}
            </span>
          ))}
          <input
            type="number"
            min={5}
            max={300}
            className="orbit-input"
            value={draft}
            aria-label="A new length, in seconds"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && add()}
          />
          <button type="button" className="orbit-btn-plain" onClick={add}>Add</button>
        </div>
      </Row>
      <Row label="Picture quality" hint="Orbit never stretches a smaller screen. Higher settings use more power.">
        <div className="orbit-segmented" role="group" aria-label="Picture size">
          {QUALITIES.map((item) => (
            <button key={item.value} type="button" aria-pressed={overlay.quality === item.value} onClick={() => setOverlay({ quality: item.value })}>{item.label}</button>
          ))}
        </div>
        <div className="orbit-segmented" role="group" aria-label="Frames a second">
          {([30, 60] as const).map((fps) => (
            <button key={fps} type="button" aria-pressed={overlay.fps === fps} onClick={() => setOverlay({ fps })}>{fps} fps</button>
          ))}
        </div>
      </Row>
      <SwitchRow label="Capture sound" hint="A chime after a screenshot, recording, or replay is saved." checked={overlay.shutter} onChange={(shutter) => setOverlay({ shutter })} />
      <RangeRow label="Chime volume" value={overlay.shutterVolume} unit="%" disabled={!overlay.shutter} onChange={(shutterVolume) => setOverlay({ shutterVolume })}>
        <button type="button" className="orbit-btn-plain" disabled={!overlay.shutter} onClick={() => playShutter(overlay.shutterVolume)}>Play it</button>
      </RangeRow>
      <SwitchRow label="Tell me when a capture is saved" checked={overlay.captureToast !== false} onChange={(captureToast) => setOverlay({ captureToast })} />
    </Group>
  );
}

function CaptureFolders({ overlay, setOverlay }: OverlayState) {
  // Only the desktop side knows where this PC keeps its Pictures and Videos.
  const [defaults, setDefaults] = useState<CaptureDirs | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void overlayCaptureDirs().then((dirs) => alive && setDefaults(dirs)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const captureFolders = FOLDERS.map((folder) => {
    const custom = overlay[folder.setting]?.trim() ?? '';
    return { ...folder, custom, path: custom || defaults?.[folder.kind] || '' };
  });
  return (
    <Group title="Capture folders" find note="Screenshots go to your Pictures folder, recordings and replays to your Videos folder, sorted by game. Files already saved stay where they are.">
      {captureFolders.map((folder) => (
        <Row key={folder.kind} label={folder.label} hint={folder.path || 'Set by the desktop app'}>
          {folder.custom && <button type="button" className="orbit-btn-plain" onClick={() => setOverlay({ [folder.setting]: undefined } as Partial<Overlay>)}>Use the default</button>}
          <button
            type="button"
            className="orbit-btn-plain"
            disabled={!folder.path}
            onClick={() => void overlayOpenKind(folder.kind).then(() => setProblem(null)).catch((reason) => setProblem(messageOf(reason)))}
          >
            Open
          </button>
          {isNative() && (
            <button
              type="button"
              className="orbit-btn-solid"
              onClick={() => void pickFolder(`Choose a folder for ${folder.label.toLowerCase()}`, folder.path || undefined).then((path) => path && setOverlay({ [folder.setting]: path } as Partial<Overlay>))}
            >
              Change
            </button>
          )}
        </Row>
      ))}
      <Problem>{problem}</Problem>
    </Group>
  );
}

function Boxes({ overlay, setOverlay }: OverlayState) {
  const [restored, setRestored] = useState(false);
  const toggle = (id: OverlayBoxId, shown: boolean) =>
    setOverlay({ hidden: shown ? [...overlay.hidden, id] : overlay.hidden.filter((item) => item !== id) });
  return (
    <>
      <Group title="Overlay boxes" find note="Press a box to hide it. You can also do this in the overlay itself.">
        <div className="orbit-setchips">
          {OVERLAY_BOXES.map((box) => {
            const shown = !overlay.hidden.includes(box.id);
            return <button key={box.id} type="button" aria-pressed={shown} onClick={() => toggle(box.id, shown)}>{box.label}</button>;
          })}
        </div>
        <Row label="Where the boxes sit" hint={restored ? 'Back in their first places.' : 'Drag them around in the overlay.'}>
          <button
            type="button"
            className="orbit-btn-solid"
            onClick={() => {
              // Zero tells a closed overlay to work out places for this screen when it opens.
              setOverlay({ layout: {}, layoutRevision: 0 });
              setRestored(true);
              void emit('overlay-layout-reset');
            }}
          >
            Restore default positions
          </button>
        </Row>
        <SwitchRow label="Live stats" hint="Frame rate, processor and graphics card." checked={overlay.liveStats !== false} onChange={(liveStats) => setOverlay({ liveStats })} />
      </Group>
      <Group title="How the boxes look" find>
        {LOOK.map(({ key, standard, ...row }) => (
          <RangeRow key={key} {...row} value={overlay.look?.[key] ?? standard} onChange={(value) => setOverlay({ look: { ...overlay.look, [key]: value } })} />
        ))}
      </Group>
    </>
  );
}

/** What the overlay does in a game, and where its captures go. */
export function OverlaySettings(props: SectionProps) {
  const state = useOverlay(props);
  const { overlay, setOverlay } = state;
  if (isNative() && desktopOs() === 'linux') {
    return (
      <Group title="Overlay in games" find note="The in-game overlay is turned off on Linux for now. Your existing overlay preferences are preserved, but they do nothing in this version." />
    );
  }
  return (
    <>
      <Group title="In a game">
        <SwitchRow label="Overlay in games" hint="Opens over the game with its shortcut." checked={overlay.enabled} onChange={(enabled) => setOverlay({ enabled })} />
        <SwitchRow label="Only while playing" hint="The shortcut does nothing when no game is running." checked={overlay.gameOnly === true} onChange={(gameOnly) => setOverlay({ gameOnly })} />
        <SwitchRow label="Tell me the overlay is ready" hint="A short notice when a game starts." checked={overlay.readyNotice !== false} onChange={(readyNotice) => setOverlay({ readyNotice })} />
      </Group>
      <Group title="Shortcuts" find>
        <ShortcutEditor
          value={overlay.shortcuts}
          onChange={(shortcuts, openShortcut) => setOverlay({ shortcuts, ...(openShortcut === undefined ? {} : { openShortcut }) })}
          openShortcut={overlay.openShortcut ?? 'Alt+X'}
          onOpenShortcutChange={(openShortcut) => setOverlay({ openShortcut })}
        />
        <SwitchRow
          label="Capture without the overlay"
          hint="The capture shortcuts also work while the overlay is closed."
          checked={overlay.captureShortcutsOutsideOverlay === true}
          onChange={(captureShortcutsOutsideOverlay) => setOverlay({ captureShortcutsOutsideOverlay })}
        />
      </Group>
      <Recording {...state} />
      <CaptureFolders {...state} />
      <Boxes {...state} />
    </>
  );
}
