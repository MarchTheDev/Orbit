import { Trash2 } from 'lucide-react';
import type { MetadataSource } from '../../types';
import { clearMetadataCache } from '../../services/metadata';
import { desktopOs } from '../../utils/platform';
import { Switch } from '../ui/Switch';
import { Group, Row, SwitchRow, type SectionProps } from './parts';
import { SourceIcon } from './SourceIcon';

export function DetailSettings({ settings, setSettings }: SectionProps) {
  const sources = settings.metadataSources ?? [];
  /** Only Linux has a use for how a game runs there. */
  const shown = sources.filter((source) => source.id !== 'protondb' || desktopOs() === 'linux');
  /** A source that changed can answer differently, so nothing old is reused. */
  const change = (patch: Parameters<typeof setSettings>[0]) => {
    clearMetadataCache();
    setSettings(patch);
  };
  const noteOf = (source: MetadataSource) => {
    if (source.kind === 'custom') return 'Saved, but Orbit cannot ask it anything yet';
    // Older versions stored a line about needing a key, which is its own row now.
    return source.note && /needs?\s+key/i.test(source.note) ? null : source.note;
  };

  return (
    <>
      <Group title="Where details come from" find note="Orbit sends these sites a game's title, never your library.">
        <ul className="orbit-setlist">
          {shown.map((source) => (
            <li key={source.id}>
              <SourceIcon id={source.id} label={source.label} url={source.url} />
              <span>
                {source.label}
                {noteOf(source) && <small>{noteOf(source)}</small>}
              </span>
              {source.kind === 'custom' ? (
                <button type="button" className="orbit-iconbtn" aria-label={`Remove ${source.label}`} title="Remove" onClick={() => setSettings({ metadataSources: sources.filter((item) => item.id !== source.id) })}><Trash2 /></button>
              ) : (
                <Switch
                  label={source.label}
                  checked={source.enabled}
                  onChange={(enabled) => change({ metadataSources: sources.map((item) => (item.id === source.id ? { ...item, enabled } : item)) })}
                />
              )}
            </li>
          ))}
        </ul>
        <Row label="SteamGridDB key" hint="Only needed for more cover choices. It stays on this PC.">
          <input
            type="password"
            className="orbit-input"
            value={settings.sgdbApiKey ?? ''}
            onChange={(event) => change({ sgdbApiKey: event.target.value })}
            placeholder="No key"
            aria-label="SteamGridDB key"
            spellCheck={false}
            autoComplete="off"
          />
        </Row>
      </Group>
      <Group title="When to look">
        <SwitchRow label="Look up a game when I add it" checked={settings.fetchMetadata ?? true} onChange={(fetchMetadata) => setSettings({ fetchMetadata })} />
        <SwitchRow label="Fill in missing details" hint="Quietly, for games already in the library." checked={settings.autoFetchMetadata ?? true} onChange={(autoFetchMetadata) => setSettings({ autoFetchMetadata })} />
      </Group>
    </>
  );
}
