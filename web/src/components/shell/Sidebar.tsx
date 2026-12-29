import {
  BookOpen, CalendarDays, ChartColumn, Clock, Download, Gamepad, Gamepad2, RefreshCw, HardDrive, House, Images, Library, ListChecks, Save, Search, Settings2, Tv,
  type LucideIcon,
} from 'lucide-react';
import type { Page, Settings } from '../../types';
import { PLACE_GROUPS } from '../../data/places';
import { customTitleBar } from '../../services/windowChrome';
import { Logo } from '../ui/Logo';
import { MusicButton } from '../MusicButton';

const ICONS: Record<Page, LucideIcon> = {
  home: House,
  library: Library,
  roms: Gamepad,
  backlog: ListChecks,
  releases: CalendarDays,
  logs: BookOpen,
  sessions: Clock,
  statistics: ChartColumn,
  album: Images,
  storage: HardDrive,
  saves: Save,
  launchers: Download,
  controllers: Gamepad2,
  sync: RefreshCw,
  settings: Settings2,
};

/** Every page, by name, always in the same place. */
export function Sidebar({
  page,
  counts,
  onNavigate,
  onOpenPalette,
  sound,
  setSound,
  showMusic,
  showBars,
  onOpenSoundSettings,
  onTv,
}: {
  page: Page;
  /** How much is waiting on a page, for the ones where the number helps. */
  counts: Partial<Record<Page, number>>;
  onNavigate: (page: Page) => void;
  onOpenPalette: () => void;
  sound: Settings['sound'];
  setSound: (next: Settings['sound']) => void;
  showMusic: boolean;
  showBars: boolean;
  onOpenSoundSettings: () => void;
  onTv: () => void;
}) {
  const drag = customTitleBar || undefined;
  const link = (target: Page, label: string) => {
    const Icon = ICONS[target];
    const count = counts[target];
    return (
      <button
        key={target}
        type="button"
        className="orbit-navlink"
        aria-current={page === target ? 'page' : undefined}
        onClick={() => onNavigate(target)}
      >
        <Icon className="size-[18px]" strokeWidth={1.5} aria-hidden />
        {label}
        {!!count && <span>{count}</span>}
      </button>
    );
  };

  return (
    <aside className="orbit-sidebar">
      <div className="orbit-brand" data-tauri-drag-region={drag}>
        <Logo className="size-6 shrink-0" animated={false} />
        Orbit
      </div>
      <button type="button" className="orbit-find" onClick={onOpenPalette}>
        <Search className="size-4" strokeWidth={1.5} aria-hidden />
        Find or do
        <kbd>Ctrl K</kbd>
      </button>
      <nav aria-label="Main">
        {PLACE_GROUPS.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <p aria-hidden>{group.label}</p>
            {group.places.map((place) => link(place.page, place.label))}
          </div>
        ))}
      </nav>
      <div className="orbit-sidebar-foot">
        {link('settings', 'Settings')}
        <div className="flex gap-2">
          <button type="button" className="orbit-tvbtn" onClick={onTv} aria-label="TV mode">
            <Tv className="size-[18px]" strokeWidth={1.5} aria-hidden /> TV mode
          </button>
          {showMusic && <MusicButton sound={sound} onChange={setSound} showBars={showBars} onOpenSettings={onOpenSoundSettings} />}
        </div>
      </div>
    </aside>
  );
}
