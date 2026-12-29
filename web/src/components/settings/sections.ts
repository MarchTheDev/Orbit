import { desktopOs } from '../../utils/platform';

/** Every part of Settings, in the order the rail lists them. */
export const SECTIONS = [
  { id: 'orbit-appearance', label: 'Appearance' },
  { id: 'orbit-library', label: 'Library' },
  { id: 'orbit-details', label: 'Game details' },
  { id: 'orbit-playing', label: 'Playing' },
  { id: 'orbit-overlay', label: 'Overlay' },
  { id: 'orbit-backups', label: 'Backups' },
  { id: 'orbit-sound', label: 'Sound' },
  { id: 'orbit-startup', label: 'Startup' },
  { id: 'orbit-data', label: 'Your data' },
  { id: 'orbit-updates', label: 'Updates' },
  { id: 'orbit-about', label: 'About' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

/** Sections that were joined into another, so an old link still lands. */
const MOVED: Record<string, SectionId> = {
  'orbit-backlog': 'orbit-library',
  'orbit-journal': 'orbit-library',
  'orbit-metadata': 'orbit-details',
  'orbit-captures': 'orbit-overlay',
  'orbit-shortcuts': 'orbit-overlay',
  'orbit-copy': 'orbit-data',
  'orbit-advanced': 'orbit-data',
  'orbit-logs': 'orbit-data',
};

export function sectionFor(id: string | null | undefined): SectionId | null {
  if (!id) return null;
  return SECTIONS.find((section) => section.id === id)?.id ?? MOVED[id] ?? null;
}

/** The id of the row a search result names: `set-` and the label, dashed. */
export const anchorFor = (label: string) =>
  `set-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

export interface SearchItem {
  label: string;
  section: SectionId;
  keywords: string;
}

export const SEARCH_ITEMS: SearchItem[] = [
  { label: 'Theme', section: 'orbit-appearance', keywords: 'appearance background accent colour colors dark light custom' },
  { label: 'Font', section: 'orbit-appearance', keywords: 'typography typeface sans serif rounded mono' },
  { label: 'Artwork on game pages', section: 'orbit-appearance', keywords: 'adaptive background hero banner picture cover' },
  { label: 'Liquid glass', section: 'orbit-appearance', keywords: 'glass frosted blur transparent acrylic' },
  { label: 'Order of the Library lists', section: 'orbit-library', keywords: 'views chips filters playing all favorites hidden reorder show hide' },
  { label: 'Add new games to the Backlog', section: 'orbit-library', keywords: 'backlog sync automatic' },
  { label: 'Add new games to the Journal', section: 'orbit-library', keywords: 'journal sync automatic' },
  { label: 'Show upcoming releases on Home', section: 'orbit-library', keywords: 'backlog calendar release dates coming soon' },
  { label: 'Where details come from', section: 'orbit-details', keywords: 'metadata sources artwork description genres steam howlongtobeat providers' },
  { label: 'SteamGridDB key', section: 'orbit-details', keywords: 'api key covers artwork portrait' },
  { label: 'Look up a game when I add it', section: 'orbit-details', keywords: 'fetch metadata automatic' },
  { label: 'Fill in missing details', section: 'orbit-details', keywords: 'background fetch metadata automatic offline' },
  { label: 'When a game starts', section: 'orbit-playing', keywords: 'window minimize tray close launch' },
  { label: 'When a game closes', section: 'orbit-playing', keywords: 'window show quit restore session' },
  { label: 'When I press close', section: 'orbit-playing', keywords: 'quit tray hide close button exit' },
  { label: 'Overlay in games', section: 'orbit-overlay', keywords: 'overlay alt x start select hotkey' },
  { label: 'Replay lengths', section: 'orbit-overlay', keywords: 'last 30 45 60 90 120 seconds custom clip' },
  { label: 'Picture quality', section: 'orbit-overlay', keywords: '720p 1080p 1440p 4k 2160 fps frames recording replay' },
  { label: 'Capture sound', section: 'orbit-overlay', keywords: 'shutter recording replay screenshot chime volume' },
  { label: 'Tell me when a capture is saved', section: 'orbit-overlay', keywords: 'toast notification screenshot recording replay' },
  { label: 'Tell me the overlay is ready', section: 'orbit-overlay', keywords: 'popup banner notice game start' },
  { label: 'Shortcuts', section: 'orbit-overlay', keywords: 'keyboard controller chords hotkeys keybinds screenshot record' },
  { label: 'Capture folders', section: 'orbit-overlay', keywords: 'screenshots recordings replays save location path directory' },
  { label: 'Overlay boxes', section: 'orbit-overlay', keywords: 'hide show fps performance clock notes audio gallery resize' },
  { label: 'How the boxes look', section: 'orbit-overlay', keywords: 'opacity transparency blur corners radius solid' },
  { label: 'Send backups to the cloud', section: 'orbit-backups', keywords: 'automatic after backup' },
  { label: 'Add a cloud', section: 'orbit-backups', keywords: 'google drive mega proton dropbox sign in ftp sftp webdav shared folder server' },
  { label: 'Connected clouds', section: 'orbit-backups', keywords: 'google drive mega proton dropbox disconnect sign out' },
  { label: 'rclone', section: 'orbit-backups', keywords: 'update folder path check' },
  { label: 'Background music', section: 'orbit-sound', keywords: 'melody chord' },
  { label: 'Volume', section: 'orbit-sound', keywords: 'music loud quiet mute' },
  { label: 'Keep playing in the background', section: 'orbit-sound', keywords: 'music unfocused other window' },
  { label: 'Your own music', section: 'orbit-sound', keywords: 'file mp3 ogg wav flac restore default' },
  { label: 'Music button in the sidebar', section: 'orbit-sound', keywords: 'top bar controls' },
  { label: 'Music visualizer', section: 'orbit-sound', keywords: 'bars' },
  { label: 'Opening animation', section: 'orbit-startup', keywords: 'startup intro motion' },
  { label: 'Start Orbit when I sign in', section: 'orbit-startup', keywords: 'boot pc login autostart' },
  { label: 'Start hidden', section: 'orbit-startup', keywords: 'tray background boot' },
  { label: 'Open in Orbit', section: 'orbit-startup', keywords: 'explorer windows linux context menu right click executable nautilus dolphin' },
  { label: 'Save or bring in a file', section: 'orbit-data', keywords: 'export import settings journal sessions copy' },
  { label: 'Data folder', section: 'orbit-data', keywords: 'directory portable where' },
  { label: 'Replay cache', section: 'orbit-data', keywords: 'clear space temporary' },
  { label: 'Log', section: 'orbit-data', keywords: 'logs diagnostics errors support report' },
  { label: 'Start over', section: 'orbit-data', keywords: 'delete remove reset library games sessions notes' },
  { label: 'Check when Orbit opens', section: 'orbit-updates', keywords: 'update version release github' },
  { label: 'Include test versions', section: 'orbit-updates', keywords: 'pre-release beta update' },
];

/** The overlay does not run on Linux, so its rows are not offered there. */
export function searchSettings(query: string, overlayOff = false): SearchItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const os = desktopOs();
  return SEARCH_ITEMS.filter((item) => {
    if (overlayOff && item.section === 'orbit-overlay' && item.label !== 'Overlay in games') return false;
    if (item.label === 'Open in Orbit' && os !== 'windows' && os !== 'linux') return false;
    const section = SECTIONS.find((entry) => entry.id === item.section)?.label ?? '';
    const text = `${item.label} ${item.keywords} ${section}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
