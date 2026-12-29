import { Plus } from 'lucide-react';
import type { FontChoice } from '../../types';
import { FONTS, themesFor } from '../../data/themes';
import { desktopOs } from '../../utils/platform';
import { Group, SwitchRow, type SectionProps } from './parts';

export function AppearanceSettings({ settings, setSettings, onOpenThemeManager }: SectionProps & { onOpenThemeManager?: () => void }) {
  const linux = desktopOs() === 'linux';
  const chosenFont = settings.fontFamily ?? 'system';
  return (
    <>
      <Group title="Theme" find>
        <div className="orbit-themes">
          {themesFor(settings.customThemes).map((theme) => (
            <button
              key={theme.id}
              type="button"
              aria-pressed={settings.theme === theme.id}
              onClick={() => setSettings({ theme: theme.id })}
              style={{ background: theme.panel, color: theme.text }}
            >
              <i style={{ background: theme.accent }} />
              <span>{theme.name}</span>
            </button>
          ))}
          <button type="button" className="is-new" onClick={() => onOpenThemeManager?.()}>
            <Plus />
            <span>{settings.customThemes?.length ? 'Edit your themes' : 'Your own'}</span>
          </button>
        </div>
      </Group>

      <Group title="Font" find>
        <div className="orbit-fonts" role="radiogroup" aria-label="Font">
          {FONTS.map((font) => (
            <button
              key={font.id}
              type="button"
              role="radio"
              aria-checked={chosenFont === font.id}
              onClick={() => setSettings({ fontFamily: font.id as FontChoice })}
              style={{ fontFamily: font.stack }}
            >
              <strong>{font.name}</strong>
              <span>{font.sample}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group title="Surfaces">
        <SwitchRow
          label="Artwork on game pages"
          hint="Shows a game's own picture beside its page."
          checked={settings.adaptiveBackground !== false}
          onChange={(adaptiveBackground) => setSettings({ adaptiveBackground })}
        />
        <SwitchRow
          label="Liquid glass"
          hint={linux ? 'Not available on Linux.' : 'Lets a little of what is behind a panel show through.'}
          checked={!linux && settings.glass !== false}
          disabled={linux}
          onChange={(glass) => setSettings({ glass })}
        />
      </Group>
    </>
  );
}
