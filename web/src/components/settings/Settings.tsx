import { useEffect, useMemo, useState } from 'react';
import type { Page } from '../../types';
import { isNative } from '../../services/native';
import { desktopOs } from '../../utils/platform';
import { scrollSettingsSectionToTop } from '../../utils/settingsNavigation';
import { PageHead } from '../ui/Page';
import { AboutSettings } from './AboutSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { BackupSettings } from './BackupSettings';
import { DataSettings, type DataActions } from './DataSettings';
import { DetailSettings } from './DetailSettings';
import { LibrarySettings } from './LibrarySettings';
import { OverlaySettings } from './OverlaySettings';
import { PlayingSettings } from './PlayingSettings';
import { SoundSettings } from './SoundSettings';
import { StartupSettings } from './StartupSettings';
import { UpdateSettings, type UpdateOffer } from './UpdateSettings';
import type { SectionProps } from './parts';
import { SECTIONS, anchorFor, searchSettings, sectionFor, type SectionId } from './sections';

const REMEMBER = 'orbit.settings.section';

function lastSection(): SectionId {
  try {
    return sectionFor(localStorage.getItem(REMEMBER)) ?? SECTIONS[0].id;
  } catch {
    return SECTIONS[0].id;
  }
}

/** Scrolls to one setting and marks it for a moment. */
function showRow(id: string) {
  const row = document.getElementById(id);
  if (!row) return;
  scrollSettingsSectionToTop(row, 'auto', { always: true });
  row.classList.remove('settings-spot');
  // A second frame, so asking for the same setting twice marks it twice.
  window.requestAnimationFrame(() => row.classList.add('settings-spot'));
  window.setTimeout(() => row.classList.remove('settings-spot'), 2400);
}

export interface SettingsPageProps extends SectionProps, DataActions, UpdateOffer {
  onOpenThemeManager?: () => void;
  onNavigate: (page: Page) => void;
  /** A section another page asked for. A new object asks again. */
  section?: { id: string } | null;
}

/** A list of sections, one of them open beside it, and a search over all of them. */
export function Settings({ section, onNavigate, onOpenThemeManager, ...props }: SettingsPageProps) {
  const [active, setActive] = useState<SectionId>(() => sectionFor(section?.id) ?? lastSection());
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<{ anchor: string } | null>(null);
  const { settings, setSettings, update, onFoundUpdate } = props;
  const base = { settings, setSettings };

  useEffect(() => {
    const asked = sectionFor(section?.id);
    if (asked) setActive(asked);
  }, [section]);

  useEffect(() => {
    try {
      localStorage.setItem(REMEMBER, active);
    } catch {
      // A private profile keeps nothing. The first section opens next time.
    }
  }, [active]);

  useEffect(() => {
    if (!target) return;
    const frame = window.requestAnimationFrame(() => showRow(target.anchor));
    return () => window.cancelAnimationFrame(frame);
  }, [target]);

  const found = useMemo(() => searchSettings(query, isNative() && desktopOs() === 'linux'), [query]);
  const searching = query.trim() !== '';
  const open = (id: SectionId, anchor?: string) => {
    setActive(id);
    setQuery('');
    setTarget(anchor ? { anchor } : null);
    if (!anchor) document.querySelector('.orbit-scroll')?.scrollTo({ top: 0 });
  };

  const body = () => {
    switch (active) {
      case 'orbit-appearance': return <AppearanceSettings {...base} onOpenThemeManager={onOpenThemeManager} />;
      case 'orbit-library': return <LibrarySettings {...base} onNavigate={onNavigate} />;
      case 'orbit-details': return <DetailSettings {...base} />;
      case 'orbit-playing': return <PlayingSettings {...base} />;
      case 'orbit-overlay': return <OverlaySettings {...base} />;
      case 'orbit-backups': return <BackupSettings {...base} />;
      case 'orbit-sound': return <SoundSettings {...base} />;
      case 'orbit-startup': return <StartupSettings {...base} />;
      case 'orbit-data': return <DataSettings {...props} />;
      case 'orbit-updates': return <UpdateSettings {...base} update={update} onFoundUpdate={onFoundUpdate} />;
      case 'orbit-about': return <AboutSettings />;
    }
  };

  return (
    <div className="orbit-page orbit-setpage">
      <PageHead title="Settings">
        <input
          type="search"
          className="orbit-input orbit-setsearch"
          value={query}
          placeholder="Find a setting"
          aria-label="Find a setting"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setQuery('');
            if (event.key === 'Enter' && found[0]) open(found[0].section, anchorFor(found[0].label));
          }}
        />
      </PageHead>
      <div className="orbit-setlayout">
        <nav aria-label="Settings sections">
          {SECTIONS.map(({ id, label }) => (
            <button key={id} type="button" aria-current={!searching && active === id ? 'page' : undefined} onClick={() => open(id)}>
              {label}
            </button>
          ))}
        </nav>
        {searching ? (
          <div className="orbit-setfound" role="status">
            {found.length === 0 && <p className="orbit-setnote">No setting matches that.</p>}
            <ul>
              {found.map((item) => (
                <li key={`${item.section}-${item.label}`}>
                  <button type="button" onClick={() => open(item.section, anchorFor(item.label))}>
                    <strong>{item.label}</strong>
                    <span>{SECTIONS.find((entry) => entry.id === item.section)?.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div id={active}>{body()}</div>
        )}
      </div>
    </div>
  );
}
