import type { Settings } from '../../types';
import type { TvPrefs } from '../../hooks/useTvPrefs';
import { Segmented } from '../ui/Popover';
import { Switch } from '../ui/Switch';

/** The panel at the side: how TV mode looks, and the ways out of it. */
export function TvOptions({
  prefs,
  onPrefs,
  sound,
  onSound,
  onAddGame,
  onOpenSettings,
  onQuit,
  onClose,
}: {
  prefs: TvPrefs;
  onPrefs: (change: Partial<TvPrefs>) => void;
  sound: Settings['sound'];
  onSound: (next: Settings['sound']) => void;
  onAddGame: () => void;
  onOpenSettings: () => void;
  onQuit: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <button type="button" className="orbit-tv-scrim" tabIndex={-1} aria-hidden="true" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="TV mode options" className="orbit-tv-options" data-tv-scroll="">
        <h2 className="orbit-title-2">Options</h2>
        <Segmented
          label="Cover size"
          value={prefs.cover}
          options={[{ value: 'compact', label: 'Small' }, { value: 'standard', label: 'Medium' }, { value: 'large', label: 'Large' }]}
          onChange={(cover) => onPrefs({ cover })}
        />
        <Segmented
          label="Order of all games"
          value={prefs.order}
          options={[{ value: 'recent', label: 'Last played' }, { value: 'az', label: 'Name' }]}
          onChange={(order) => onPrefs({ order })}
        />
        <Segmented
          label="Games to show"
          value={prefs.scope}
          options={[{ value: 'all', label: 'All' }, { value: 'startable', label: 'Ready to play' }]}
          onChange={(scope) => onPrefs({ scope })}
        />
        <Segmented
          label="Picture brightness"
          value={prefs.dim}
          options={[{ value: 'soft', label: 'Bright' }, { value: 'balanced', label: 'Medium' }, { value: 'deep', label: 'Dark' }]}
          onChange={(dim) => onPrefs({ dim })}
        />
        <div className="orbit-tv-switch">
          <span>Picture behind the page</span>
          <Switch label="Picture behind the page" checked={prefs.backdrop} onChange={(backdrop) => onPrefs({ backdrop })} />
        </div>
        <div className="orbit-tv-switch">
          <span>Music while browsing</span>
          <Switch
            label="Music while browsing"
            checked={sound?.enabled !== false}
            onChange={(enabled) => onSound({ ...(sound ?? { volume: 0.35, unfocused: false }), enabled })}
          />
        </div>
        <div className="orbit-tv-links">
          <button type="button" onClick={onAddGame}>Add a game</button>
          <button type="button" onClick={onOpenSettings}>Orbit settings</button>
          <button type="button" onClick={onQuit}>Quit Orbit</button>
          <button type="button" data-tv-start="" onClick={onClose}>Close options</button>
        </div>
      </div>
    </>
  );
}
