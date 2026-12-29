import { useState } from 'react';
import { Cloud, FolderOpen, FolderSync, Monitor, RefreshCw, X } from 'lucide-react';
import type { SyncState } from '../../hooks/useSync';
import { pickFolder } from '../../services/desktop';
import { partIsOn, type SyncPart, type SyncPlace, type SyncSettings } from '../../services/sync';
import type { Page, Settings } from '../../types';
import { fmtAgo } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PageHead } from '../ui/Page';
import { Row, SwitchRow } from '../settings/parts';

const PARTS: { part: SyncPart; label: string; hint?: string }[] = [
  { part: 'sessions', label: 'Playtime and sessions' },
  { part: 'ratings', label: 'Ratings, reviews and favorites' },
  { part: 'journal', label: 'Journal and playthroughs' },
  { part: 'lists', label: 'Status, backlog and saved views' },
  { part: 'games', label: 'Games only the other PC has', hint: 'They join the library here and wait for a program.' },
  { part: 'saves', label: 'Save files' },
  { part: 'settings', label: 'Theme and font' },
];

const placeName = (place: SyncPlace) => (place.kind === 'folder' ? place.path : `${place.provider}, in ${place.folder || 'Orbit'}`);

/** The same library on every PC, through a folder or a cloud the player has. */
export function Sync({
  settings,
  onChange,
  state,
  onNavigate,
}: {
  settings: Settings;
  onChange: (patch: Partial<SyncSettings>) => void;
  state: SyncState;
  onNavigate: (page: Page) => void;
}) {
  const [stopping, setStopping] = useState(false);
  const { place, parts, name, auto } = settings.sync ?? {};
  const backedUp = settings.saves?.auto?.length ?? 0;

  if (!place) return <SetUp settings={settings} onChoose={(chosen) => onChange({ place: chosen, joining: true })} onNavigate={onNavigate} />;

  const others = state.pcs.filter((pc) => !pc.here);
  const never = state.pcs.length === 0;
  return (
    <div className="orbit-page orbit-sync">
      <PageHead title="Sync" meta={never ? 'Ready for its first sync' : others.length === 0 ? 'Set up Sync on the other PC next, with the same folder or cloud' : `${others.length + 1} PCs share this library`}>
        <button type="button" className="orbit-btn-solid" disabled={state.busy} onClick={() => void state.syncNow()}>
          <RefreshCw className={state.busy ? 'animate-spin' : undefined} /> {state.busy ? 'Syncing' : 'Sync now'}
        </button>
      </PageHead>

      {state.error && <p className="orbit-error-line" role="alert">{state.error}</p>}

      {state.choices.map((choice) => (
        <section key={choice.game.id} className="orbit-sync-choice">
          <h2 className="orbit-title-2">Which {choice.game.title} save should stay?</h2>
          <p className="orbit-quiet">It was played here and on {choice.from} before they synced. The save you don’t keep goes to Saves.</p>
          <div>
            <button type="button" className="orbit-btn-solid" disabled={state.busy} onClick={() => void state.choose(choice, 'here')}>This PC, {fmtAgo(choice.hereAt)}</button>
            <button type="button" className="orbit-btn-solid" disabled={state.busy} onClick={() => void state.choose(choice, 'there')}>{choice.from}, {fmtAgo(choice.thereAt)}</button>
          </div>
        </section>
      ))}

      {!never && (
        <ul className="orbit-rows orbit-sync-pcs">
          {state.pcs.map((pc) => (
            <li key={pc.id}>
              <div className="orbit-rows-main">
                <Monitor size={20} strokeWidth={1.5} aria-hidden />
                <div><strong>{pc.name}</strong><small>{pc.here ? 'This PC' : pc.os}</small></div>
              </div>
              <span className="orbit-quiet">{pc.here ? 'Synced' : 'Last seen'} {fmtAgo(pc.syncedAt)}</span>
              {!pc.here && <button type="button" className="orbit-iconbtn" aria-label={`Take ${pc.name} off the list`} title="Take off the list. What it brought stays." onClick={() => void state.forget(pc)}><X /></button>}
            </li>
          ))}
        </ul>
      )}

      <section>
        <h2 className="orbit-title-2">What travels</h2>
        {PARTS.map(({ part, label, hint }) => (
          <SwitchRow
            key={part}
            label={label}
            hint={part === 'saves' ? <SavesHint count={backedUp} homeless={state.homeless} onOpen={() => onNavigate('saves')} /> : hint}
            checked={partIsOn(settings.sync, part)}
            onChange={(on) => onChange({ parts: { ...parts, [part]: on } })}
          />
        ))}
      </section>

      <section>
        <h2 className="orbit-title-2">This PC</h2>
        <Row label="Name" hint="What the other PCs show">
          <input className="orbit-input" aria-label="Name of this PC" maxLength={40} defaultValue={name ?? ''} placeholder={state.pcs.find((pc) => pc.here)?.name ?? 'Its own name'} onBlur={(event) => onChange({ name: event.target.value.trim() })} />
        </Row>
        <SwitchRow label="Sync by itself" hint="When Orbit opens, after a game, and when you come back to it" checked={auto !== false} onChange={(on) => onChange({ auto: on })} />
        <Row label={place.kind === 'folder' ? 'Shared folder' : 'Shared cloud'} hint={placeName(place)}>
          <button type="button" className="orbit-btn-plain" onClick={() => setStopping(true)}>Stop syncing</button>
        </Row>
      </section>

      {stopping && (
        <ConfirmDialog
          title="Stop syncing this PC?"
          description="Everything stays in this library and on the other PCs. They only stop hearing from each other."
          confirmLabel="Stop syncing"
          onCancel={() => setStopping(false)}
          onConfirm={() => {
            onChange({ place: null });
            setStopping(false);
          }}
        />
      )}
    </div>
  );
}

function SavesHint({ count, homeless, onOpen }: { count: number; homeless: string[]; onOpen: () => void }) {
  return (
    <>
      {count === 0 ? 'Turn on backups after each session for a game, and its saves travel too.' : `For the ${count === 1 ? 'game' : `${count} games`} backed up after each session.`}
      {homeless.length > 0 && ` Choose where ${homeless.join(', ')} ${homeless.length === 1 ? 'keeps its' : 'keep their'} saves on this PC.`}
      {' '}<button type="button" className="orbit-inline" onClick={onOpen}>Open Saves</button>
    </>
  );
}

function SetUp({ settings, onChoose, onNavigate }: { settings: Settings; onChoose: (place: SyncPlace) => void; onNavigate: (page: Page) => void }) {
  const clouds = settings.saves?.clouds ?? [];
  const folder = async () => {
    const path = await pickFolder('Choose a folder every PC can reach');
    if (path) onChoose({ kind: 'folder', path });
  };
  return (
    <div className="orbit-page orbit-sync">
      <PageHead title="Sync" meta="Playtime, ratings, notes and saves follow you between your PCs" />
      <section>
        <h2 className="orbit-title-2">Where should your PCs meet?</h2>
        <p className="orbit-quiet">Choose the same place on each PC. There is no Orbit account and no server of ours in between.</p>
        <div className="orbit-sync-places">
          <button type="button" onClick={() => void folder()}>
            <FolderSync aria-hidden />
            <span><strong>A shared folder</strong><small>In Dropbox, OneDrive or Syncthing, on a network drive, or on a USB stick</small></span>
          </button>
          {clouds.map((cloud) => (
            <button key={cloud.remote} type="button" onClick={() => onChoose({ kind: 'cloud', remote: cloud.remote, own: cloud.own, folder: cloud.folder ?? '', provider: cloud.provider })}>
              <Cloud aria-hidden />
              <span><strong>{cloud.provider}</strong><small>{cloud.account || 'The cloud your backups go to'}</small></span>
            </button>
          ))}
          {clouds.length === 0 && (
            <button type="button" onClick={() => onNavigate('saves')}>
              <FolderOpen aria-hidden />
              <span><strong>A cloud</strong><small>Connect Google Drive, OneDrive or another one in Saves first</small></span>
            </button>
          )}
        </div>
      </section>
      <section>
        <h2 className="orbit-title-2">What happens to what I have?</h2>
        <p className="orbit-quiet">Nothing is lost. Sessions from both PCs are kept, the latest rating or status counts, and notes written on both are put together. Removing a game from one PC leaves it on the other. Orbit keeps a copy of this library from before the first sync.</p>
      </section>
    </div>
  );
}
