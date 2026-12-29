import type { SyncSettings } from './services/sync';
import type { ControllerSettings } from './utils/padMap';

/**
 * One capture shortcut as a controller sees it.
 *
 * `hold` is a button held down first - LB in the shipped shortcuts - and
 * `button` is the one that completes the chord. A chord with no `hold` is the
 * single button on its own. Both are the standard gamepad indices the rest of
 * Orbit uses: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Select, 9 Start,
 * 12 up, 13 down, 14 left, 15 right.
 */
export interface PadChord {
  hold: number | null;
  button: number;
}

/** The three things a shortcut can do from inside a game. */
export interface OverlayShortcuts {
  pad: { shot: PadChord; record: PadChord; replay: PadChord };
  /**
   * Keyboard combinations as the system parses them - 'F12', 'Ctrl+KeyS' - which
   * the settings page draws as 'F12' and 'Ctrl + S'. An empty string is a
   * shortcut that was turned off, not one that should fall back.
   */
  keys: { shot: string; record: string; replay: string };
}

export type GameStatus = 'backlog' | 'playing' | 'completed' | 'dropped';
export type PlanPlatform = 'Steam' | 'Epic Games' | 'Nintendo' | 'Other';
/** The chips narrow the one shelf; Backlog is its own page. */
export type LibraryFilter = 'all' | 'playing' | 'favorites' | 'hidden';

/** Everything that decides which games the shelf holds, and in what order. */
export interface LibraryQuery {
  filter: 'all' | 'favorites' | 'hidden';
  status: GameStatus | null;
  genre: string | null;
  /** Only games that have been played, only ones that have not, or either. */
  played: boolean | null;
  start: 'any' | 'steam' | 'lutris' | 'rom' | 'local' | 'tracked';
  /** How long the main story is. */
  length: 'any' | 'short' | 'medium' | 'long' | 'unknown';
  /** The player's own rating. */
  rated: 'any' | 'high' | 'low' | 'none';
  /** How it runs on Linux. */
  proton: 'any' | ProtonTier;
  sort: SortKey;
}

/** A named query. The player's own are saved with the settings. */
export interface LibraryView {
  id: string;
  name: string;
  query: LibraryQuery;
}
export type OtherLauncher =
  | 'Epic Games'
  | 'Ubisoft Connect'
  | 'GOG Galaxy'
  | 'EA app'
  | 'Xbox'
  | 'Heroic Games Library'
  | 'Amazon Luna'
  | 'Lutris';
export type LauncherId = 'Steam' | OtherLauncher;
export type FontChoice = 'system' | 'rounded' | 'serif' | 'mono' | 'humanist' | 'book';

export interface HltbData {
  /** Canonical title from the broad HLTB catalogue search, when available. */
  gameName?: string;
  main: number; // hours
  mainExtra: number;
  completionist: number;
  source: 'hltb' | 'estimate';
}

/** A full HLTB catalogue result, with its cover and available playtime data. */
export interface HltbSuggestion {
  id: number;
  name: string;
  coverUrl: string | null;
  hltb: HltbData;
}

/** HLTB's own description and platform list from its game page. */
export interface HltbGameDetails {
  description: string;
  platforms: string[];
  releaseDate?: string | null;
  releaseRegions?: string[];
  developers?: string[];
  publishers?: string[];
  genres?: string[];
  wikipediaSummary?: string | null;
}

/**
 * What a store knows about a game.
 *
 * The name predates Orbit fetching anything other than IGDB: details now come
 * from the Steam catalogue by default and from IGDB when a Twitch app has been
 * saved, which is what `source` says.
 */
export type ProtonTier = 'native' | 'platinum' | 'gold' | 'silver' | 'bronze' | 'borked' | 'unknown';

/** What players say on ProtonDB about running a store game on Linux. */
export interface ProtonReport {
  appId: number;
  tier: ProtonTier;
  /** What recent reports say, when that differs. */
  lately: Exclude<ProtonTier, 'native' | 'unknown'> | null;
  total: number;
  /** When it was asked. */
  at: string;
}

export interface MetaData {
  /**
   * True once the player has corrected something about this game by hand.
   *
   * Background lookups leave it alone from then on: a title typed in on purpose
   * must not be quietly replaced by whatever the store thinks the file name
   * means. Buttons that ask for a fresh lookup still work, because those are
   * asked for rather than assumed.
   */
  edited?: boolean;
  /** How the cover fills its frame: `cover` crops, `contain` fits it whole. */
  coverFit?: 'cover' | 'contain';
  /** A cover chosen by the player must not be replaced by background lookups. */
  coverUrlCustom?: boolean;
  /** A custom stage backdrop chosen by the player is kept across metadata refreshes. */
  backgroundUrlCustom?: boolean;
  /** What the store calls the game, when the lookup started from an app id. */
  name?: string | null;
  summary: string;
  genres: string[];
  developer: string;
  releaseYear: number | null;
  /** Full release date string (e.g. "Dec 11, 2026", "2027-02-19", or "Coming soon"). */
  releaseDate?: string | null;
  /** True when the game has not released yet. */
  comingSoon?: boolean;
  rating: number | null;
  /** Portrait artwork, when an enabled source has it. */
  coverUrl?: string | null;
  /** Which source supplied the portrait, independently of description details. */
  coverSource?: 'steam' | 'steamgriddb' | 'web' | null;
  /** The wide header picture, which every store page has. */
  headerUrl?: string | null;
  /** Bigger, softer art for the backdrop of a game's own page, when there is a
   *  separate one. Falls back to the header. */
  backgroundUrl?: string | null;
  backgroundSource?: 'steam' | 'steamgriddb' | 'web' | null;
  /** Provider that supplied each populated field; used when merging metadata. */
  fieldSources?: Record<string, string>;
  /**
   * Fields the player corrected by hand. Background lookups fill everything
   * else, but never replace one of these. This replaces the old all-or-nothing
   * `edited` flag: fixing a cover no longer freezes the description forever.
   */
  lockedFields?: string[];
  /** How sure the catalogue match is: an app id or exact title beats a guess. */
  matchConfidence?: 'exact' | 'close' | 'manual' | 'unknown';
  /** The catalogue title the match was made against, for the editor to show. */
  matchTitle?: string | null;
  /** When the details were last fetched, so stale records can be refreshed. */
  fetchedAt?: string;
  /** The store's own id, so Play can hand the game to Steam. */
  steamAppId?: number | null;
  /** Kept on Linux only. */
  proton?: ProtonReport;
  source?: 'steam' | 'steamgriddb' | 'web' | 'none' | 'estimate';
}

/**
 * How a game gets started.
 *
 * `none` means Orbit only runs the clock, and the player starts the game
 * themselves, Play still works, it just does not launch anything. `steam` is
 * not something the launch editor offers: it is set on games brought in from a
 * Steam library, which have to go through Steam to start at all.
 */
/**
 * One line of a game's own environment, written as a name and a value.
 *
 * The name is checked on the desktop side before it reaches the process: a
 * name that is not letters, digits and underscores is a typo, not a variable.
 */
export interface EnvVar {
  key: string;
  value: string;
}

/**
 * The switches that make one Windows game behave better on Linux.
 *
 * The set Faugus and Lutris both offer, because they are what the pieces
 * underneath read: GameMode for the system's performance profile, MangoHud for
 * the overlay, and Proton's own environment for the rest. A switch that is off
 * is not written at all, so the game sees what the machine normally gives it.
 */
export interface WineTweaks {
  /** Run the game under `gamemoderun`. */
  gamemode: boolean;
  /** Run it under `mangohud`. */
  mangohud: boolean;
  /** `PROTON_PREFER_SDL=1`: the controller through SDL, for pads some games miss. */
  sdl: boolean;
  /** `PROTON_ENABLE_WAYLAND=1`: Wine's own Wayland driver. */
  wayland: boolean;
  /** `PROTON_USE_WOW64=1`: 32-bit games through the 64-bit driver. */
  wow64: boolean;
  /** `WINEFSYNC`: true forces it on, false off, null leaves the machine's own. */
  fsync: boolean | null;
  /** `WINEESYNC`, the same three ways. */
  esync: boolean | null;
  /** `DXVK_HUD`, such as `fps,frametimes`. Empty means none. */
  hud: string;
  /** `GAMEID`, umu's name for the game: it is what applies its collected fixes. */
  gameid: string;
  /** `WINEDLLOVERRIDES`, such as `d3d11=n,b`. */
  dllOverrides: string;
  /** Anything else the player wants in the environment. */
  env: EnvVar[];
}

export type LaunchTarget =
  | { kind: 'none' }
  | { kind: 'executable'; path: string; args: string; workingDir: string | null }
  | { kind: 'steam'; appId: number }
  | {
      kind: 'wine';
      path: string;
      args: string;
      /** The Wine prefix. Empty means Wine's default, or Proton's shared one. */
      prefix: string | null;
      /** The wine binary. Empty means `wine` on PATH, or the one in Settings. */
      wine: string | null;
      /** A Proton build to run it through, as the folder it lives in. */
      proton?: string | null;
      /** The switches for this game. Missing means all of them off. */
      tweaks?: WineTweaks;
    }
  | {
      kind: 'lutris';
      slug: string;
      gameId: number | null;
      exe: string | null;
      prefix: string | null;
    }
  /** Opened with the emulator its system uses on the ROMs page. */
  | { kind: 'rom'; system: string; path: string };

/** One Proton build on this machine. */
export interface ProtonBuild {
  /** The folder, which is also what a game stores. */
  id: string;
  name: string;
  path: string;
  /** Orbit, Steam, or the launcher that fetched it. */
  source: string;
  /** What its own `version` file says, when it has one. */
  version: string;
  /** True for a build Orbit downloaded, so only those can be removed here. */
  orbit: boolean;
}

/** One downloadable Proton-GE release. */
export interface ProtonRelease {
  tag: string;
  url: string;
  /** Bytes, as GitHub states them. Zero when it does not say. */
  size: number;
  published: string;
  installed: boolean;
}

/**
 * A program Orbit starts at the same time as the game.
 *
 * The same list does two jobs, which is why it is one list rather than two
 * concepts: a tool that has to be running with the game (Losless Scaling, a
 * frame-rate limiter, a mod manager) is started alongside every time, and a
 * profile launch that only applies to one way of starting the game — a
 * different save directory, a different mod set — is named and picked from the
 * Play arrow instead. `when` is the difference, and a tool that has always been
 * started with the game stays "alongside" without anyone having to think about
 * it.
 */
export interface Companion {
  path: string;
  args: string;
  /** An optional URL opened in the system browser when the game starts. */
  url?: string | null;
  /** When launched from the Play menu, open a tracked session for the game. */
  countsAsPlaying?: boolean;
  /**
   * What the player called this profile, when it is one.
   *
   * Empty for a program: a program's name is its file. A named profile is
   * offered by name in the Play arrow and is never started on its own, because
   * "start Lossless Scaling" is not a way to play the game.
   */
  name?: string;
  /**
   * `alongside` starts with every launch and is never offered on its own;
   * `alternative` is another way to start the game, offered from Play.
   *
   * The field arrived after the list did, so a companion without one is an
   * `alongside` one — which is every program saved by an older build.
   */
  when?: 'alongside' | 'alternative';
  /** Programs or a web page started when this profile is chosen. */
  starts?: string[];
  /** Extra arguments added to the game's own for this profile. */
  extraArgs?: string;
  /** A different working directory, such as a different mod set. */
  workingDir?: string | null;
}

export interface LaunchInfo {
  kind: LaunchTarget['kind'];
  label: string;
  startsSomething: boolean;
  path: string | null;
}

export interface Game {
  id: string;
  title: string;
  /** True for a game the player means to play but does not have here. */
  planned?: boolean;
  /** The store or console the player means to get this planned title for. */
  planPlatform?: PlanPlatform;
  /**
   * On the library's shelf with nothing to start yet.
   *
   * A game added by title alone is in the library from the moment it is added:
   * the program can be pointed at later, and until then it is a game timed by
   * hand. A game written down on the Backlog is the other way round, and says
   * so with `planned`.
   */
  inLibrary?: boolean;
  /**
   * Kept out of the library without being taken out of it.
   *
   * A hidden game is still in Orbit: its sessions, its notes and its playtime
   * are all there, and it can be started again the moment it is unhidden. It is
   * only out of the way, which is what a finished game or one somebody does not
   * want to see every day needs.
   */
  hidden?: boolean;
  /** The player's own rating in half stars, 1 to 10. Nothing or 0 is not rated. */
  myRating?: number;
  /** What the player thought of it. */
  review?: string;
  /** Achievements as last read, with the player's own ticks. */
  achievements?: Achievement[];
  /** What Orbit starts. Always present, defaulting to time-only. */
  launch: LaunchTarget;
  exePath: string | null;
  installDir: string | null;
  drive: string; // e.g. "C:"
  sizeBytes: number;
  sizeGb: number;
  status: GameStatus;
  favorite: boolean;
  /**
   * A total the player typed in. When it is above zero it replaces the sum of
   * sessions, so playtime added before Orbit was tracking still counts.
   */
  manualPlaySecs: number;
  /**
   * Everything played, in seconds: the sessions plus any time typed in by hand.
   *
   * Seconds rather than minutes because rounding down hid short sessions: a
   * session under a minute used to add nothing at all to the total.
   */
  playSecs: number;
  lastPlayed: string | null;
  addedAt: string;
  notes: string;
  coverPath: string | null;
  /** What a store knows about the game. */
  meta?: MetaData;
  hltb?: HltbData;
  /** Programs started alongside the game, such as a frame-rate tool. */
  companions: Companion[];
  hue: number; // fallback cover gradient
  sessionCount: number;
  longestSecs: number;
  /** True while a session for this game is open. */
  running: boolean;
}

export type SortKey = 'title' | 'lastPlayed' | 'playtime' | 'added' | 'size' | 'rating' | 'manual';

/** What is written under a cover on the shelf. */
export type CoverLabel = 'nothing' | 'title' | 'title-info';
/** The shape every cover is drawn in. */
export type CoverShape = '2:3' | '3:4' | '1:1' | '16:9';
/** How hard the corners of every cover are. */
export type CoverCorners = 'square' | 'soft' | 'round';

/** The top-level screens; Settings is reached from the menu. */
export type Page =
  | 'home' | 'library' | 'roms'
  | 'backlog' | 'releases' | 'logs' | 'sessions' | 'statistics' | 'album'
  | 'storage' | 'saves' | 'launchers' | 'controllers' | 'sync'
  | 'settings';

/** A game imported from a Steam library. */
/** One achievement, as the game's Steam Community page lists it. */
export interface Achievement {
  /** Steam's own API name, which does not change when a title does. */
  id: string;
  name: string;
  description: string;
  icon: string;
  /** The share of players who have it, as a percentage. */
  percent: number;
  /** The player's own mark, kept in the library. Locked until they say so. */
  unlocked: boolean;
  /**
   * When it was unlocked, in seconds since the epoch.
   *
   * Only Steam knows this, and only when it has been asked with a key. Zero
   * means locked, or unlocked by hand, which has no moment attached.
   */
  unlockedAt?: number;
}

/** A suggested game while a title is being typed. */
export interface GameSuggestion {
  appId: number;
  name: string;
  coverUrl: string | null;
}

/** A still from the store page, thumbnailed and full. */
export interface GameFactShot {
  thumb: string;
  full: string;
}

/** A trailer, with the playable file the store page publishes. */
export interface GameFactMovie {
  name: string;
  thumbnail: string;
  mp4: string | null;
  webm: string | null;
}

/** How players received the game, in the store's own words and numbers. */
export interface GameFactReviews {
  summary: string;
  percent: number;
  total: number;
}

/**
 * Everything the store can say about a game before it is anyone's.
 *
 * Shown by the planning sheet that opens from a search suggestion: what the
 * game is, who made it, what it costs, how it was received, and the pictures
 * that make a decision. Filled from Bonker's cache of the Steam catalogue with
 * the store page filling the gaps; how long it takes arrives separately, from
 * HowLongToBeat, because the store does not know it.
 */
export interface GameFacts {
  appId: number;
  name: string;
  summary: string;
  /** The longer store text, plain and trimmed to a page. */
  description: string;
  genres: string[];
  releaseYear: number | null;
  /** The date as the store writes it, "Aug 21, 2012". */
  releaseDate: string | null;
  comingSoon: boolean;
  isFree: boolean;
  /** What the store asks, already in the reader's currency. */
  priceText: string | null;
  developer: string | null;
  publisher: string | null;
  homepage: string | null;
  headerUrl: string | null;
  heroUrl: string | null;
  portraitUrl: string | null;
  logoUrl: string | null;
  screenshots: GameFactShot[];
  movies: GameFactMovie[];
  reviews: GameFactReviews | null;
  /** The low end of what runs it, in the store's own words. */
  pcMinimum: string | null;
}

/** A program found while looking through a folder, for the import dialog. */
export interface FolderProgram {
  folder: string;
  title: string;
  exePath: string;
  sizeBytes: number;
  folderBytes: number;
  depth: number;
}

/** A game imported from a Steam library. */
export interface SteamGame {
  appId: number;
  name: string;
  installDir: string;
  sizeBytes: number;
  lastPlayed: number | null;
  library: string;
}

/** A locally discovered install from a launcher other than Steam. */
export interface LauncherGame {
  launcher: string;
  name: string;
  installDir: string;
  /** A path recorded by Epic, if it still exists; imports do not auto-launch it. */
  exePath: string | null;
  sizeBytes: number;
  /** Lutris's own slug, when the row came from there. */
  slug?: string | null;
  /** Lutris's numeric id, for `lutris:rungameid`. */
  lutrisId?: number | null;
  runner?: string | null;
  winePrefix?: string | null;
}

/** One play session, as stored. */
export interface Session {
  id: number;
  gameId: string;
  gameTitle: string;
  startedAt: number; // Unix seconds
  endedAt: number | null;
  durationSecs: number;
  category: string;
  note: string;
  /** True when the time was typed in rather than played. */
  manual: boolean;
  endedBy: string | null;
  /** Which run this time was played on. The game's total is still the whole game. */
  playthroughId?: string | null;
  playthroughName?: string;
}

/**
 * A note the player wrote about a game, with the moment and the time it covers.
 *
 * Nothing creates these automatically. They are the player's own record, such as
 * "finished main story" or "beat the DLC", and unlike a session the date and the
 * duration are both chosen by hand.
 */
export interface GameLog {
  id: number;
  gameId: string;
  /** The game's title, filled in when logs are read across the library. */
  gameTitle?: string;
  /** When it happened, as Unix seconds. */
  at: number;
  /** How much playtime the note is about, in seconds. */
  secs: number;
  note: string;
  /** Longer free text about this entry, separate from what happened. */
  details: string;
  createdAt: number;
  /** Which run this entry belongs to. */
  playthroughId?: string | null;
  playthroughName?: string;
}

/**
 * One run of a game.
 *
 * Journal entries and notes belong to the run. Time already counted stays on
 * the game, so two playthroughs do not split the hours in half.
 */
export interface Playthrough {
  id: string;
  gameId: string;
  name: string;
  notes: string;
  current: boolean;
}

/** The session in progress, if there is one. */
export interface ActiveSession {
  sessionId: number;
  gameId: string;
  gameTitle: string;
  startedAt: number; // Unix seconds
  /** The same moment in milliseconds, for a clock that ticks without rounding. */
  startedAtMs: number;
  /** True when Orbit started nothing, so the player stops it by hand. */
  manual: boolean;
}

export interface Stats {
  /** Every second in the library: sessions plus any time typed in by hand. */
  totalSecs: number;
  /**
   * The seconds the sessions recorded, on their own.
   *
   * Kept apart from `totalSecs` because the Sessions page is about sessions: a
   * game whose time was typed in by hand is tracked, but it is not a session,
   * and averaging hand-written time into "average session" was wrong.
   */
  sessionSecs: number;
  /**
   * How many games have been played, counted from the sessions themselves.
   *
   * Deleting the last session of a game has to stop it counting, which is what
   * made this read off the session table rather than off the library's cached
   * playtime.
   */
  trackedGames: number;
  totalGames: number;
  sessionCount: number;
  longestSecs: number;
  firstPlay: number | null;
  lastPlay: number | null;
}

/** Boxes the overlay can show. Hidden ones stay out until Settings turns them back on. */
export const OVERLAY_BOXES = [
  { id: 'fps', label: 'FPS' },
  { id: 'performance', label: 'Performance' },
  { id: 'clock', label: 'Clock' },
  { id: 'notes', label: 'Notes' },
  { id: 'player', label: 'Playing' },
  { id: 'audio', label: 'Audio' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'capture', label: 'Capture' },
] as const;

export type OverlayBoxId = (typeof OVERLAY_BOXES)[number]['id'];

/** A site Orbit can ask for a game's details or pictures. */
export interface MetadataSource {
  id: string;
  label: string;
  enabled: boolean;
  kind: 'builtin' | 'custom';
  url?: string;
  note?: string;
}

export interface Theme {
  id: string;
  name: string;
  bg: string;
  panel: string;
  panel2: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  onAccent?: string;
  /** Built-in palette used as the source for a one-colour custom theme. */
  baseThemeId?: string;
  /** The single chosen colour used to tint a custom palette. */
  themeColor?: string;
  /** Color generation style for simple two-colour custom palettes. */
  themeMode?: 'graded' | 'dark' | 'light-graded' | 'light';
  primaryColor?: string;
  secondaryColor?: string;
}

export interface Settings {
  /** Where this PC meets the others, and what goes along. */
  sync?: SyncSettings;
  /** What a controller's buttons do inside Orbit. */
  controller?: ControllerSettings;
  /** Player-created palettes, managed on the in-app Custom themes page. */
  customThemes?: Theme[];
  theme: string;
  /** The system font stack used throughout the interface. */
  fontFamily?: FontChoice;
  /** The order of the Library filter chips. Missing filters are appended. */
  libraryFilterOrder?: LibraryFilter[];
  /** Library filters the player has chosen not to show. */
  hiddenLibraryFilters?: LibraryFilter[];
  /** Views of the library the player has saved, in the order they are shown. */
  libraryViews?: LibraryView[];
  /**
   * Folders games are installed in. Orbit will only ever move a game between
   * these, and never touches a game that sits outside them.
   */
  libraryFolders: string[];
  /**
   * Whether Orbit reads the Steam library at launch and adds anything that is
   * installed but missing here. Off by default: nothing arrives without the
   * player asking for it.
   */
  steamOnLaunch: boolean;
  /**
   * Where Steam is installed, for the installs Orbit cannot find on its own.
   *
   * Linux and sandboxed builds are the usual reason: Steam under Flatpak or snap
   * sits in a folder of its own, and a player who relocated it has moved it
   * somewhere no list of guesses covers. Empty means Orbit works it out from the
   * machine, which is enough on Windows.
   */
  steamPath?: string;
  /**
   * Where a launcher keeps its files, when the places Orbit looks by default do
   * not cover it: a Flatpak sandbox, a portable install, a drive the walk does
   * not reach. Only launchers that can be pointed somewhere appear here.
   */
  launcherPaths?: Partial<Record<OtherLauncher, string>>;
  /** Other launcher libraries to rescan on Orbit launch. Off for every launcher by default. */
  launcherScanOnLaunch?: OtherLauncher[];
  /** Whether Orbit should be registered to start when the user signs in. Off by default. */
  launchOnStartup?: boolean;
  /** Keep the window hidden in the tray when Orbit is started by the sign-in entry. */
  launchOnStartupBackground?: boolean;
  /** Add or remove Orbit's per-user Windows Explorer action for `.exe` files. On by default. */
  openExeInOrbit?: boolean;
  /**
   * A SteamGridDB API key, for the community's artwork on top of Steam's own.
   *
   * Empty means SteamGridDB is never asked: the store's catalogue needs no key
   * and stays the default. A key is free but it is personal, so Orbit neither
   * ships one nor invents one.
   */
  sgdbApiKey?: string;
  /** Where metadata can be fetched from: each source can be toggled, reordered, or added. */
  metadataSources?: MetadataSource[];
  /** Fetch details and cover art when a game is added. */
  fetchMetadata: boolean;
  /** Also fill in details for games that are already in the library. */
  autoFetchMetadata: boolean;
  /**
   * The player's own order for the library, as game ids.
   *
   * Kept here rather than in the browser's storage, so an order someone
   * arranged survives clearing the WebView profile. Ids that no longer exist
   * are simply ignored, and a game that is not in the list sits at the end.
   */
  sortOrder: string[];
  /** How big the covers and rows are drawn, as a percentage. */
  coverScale: number;
  /**
   * How every cover is drawn when a game has not chosen for itself.
   *
   * The single largest thing about how a library looks. A portrait poster in a
   * wide tile is a strip of a face; a wide banner in a tall tile loses the
   * wordmark. `smart` guesses from the picture's shape, which is right often
   * enough that nobody has to think about it, and the other two are the answer
   * when the guess is wrong for a whole library - a wall of Steam banners, or a
   * wall of painted posters.
   */
  coverFit?: 'smart' | 'cover' | 'contain';
  /**
   * Liquid glass: panels become frosted, the window behind them is a slow wash of
   * the theme's accent, and the bar and the sheets sit on top of it.
   *
   * Off by default. It is the most expensive thing the interface can do - a
   * backdrop filter is a texture per layer - so it is a choice rather than the
   * look, and it never applies on Linux, where WebKitGTK keeps those textures
   * until the window stalls.
   */
  glass?: boolean;
  /**
   * The room takes its colour from the game in hand.
   *
   * On by default: the selected game's cover is thrown a long way out of focus
   * behind the page, and its own hue is washed over the shell, so moving
   * through the library changes the light in the room. Off is Orbit's flat
   * look, unchanged, for anyone who wants the app to stay the colour of its
   * theme.
   */
  adaptiveBackground?: boolean;
  /**
   * Where the tint behind a hovered cover comes from.
   *
   * On by default: the picture's own colours, so the tile reads as one thing.
   * Turned off, the tile is tinted with Orbit's theme colours instead, so the
   * whole library reads as one thing.
   */
  coverTint: boolean;
  /**
   * The player's own order for the tabs along the top.
   *
   * The shape of the app is the same for everybody, but the order somebody
   * works in is not: an imported Steam library wants Library first, somebody
   * clearing a backlog wants Backlog first. Missing tabs are appended where
   * they belong, so an order saved before a tab existed still shows that tab
   * rather than hiding it.
   */
  tabOrder?: Page[];
  /**
   * The player's own order for the games in the Journal, as game ids.
   *
   * The Journal has its own question from the library's: which game am I in the
   * middle of writing about. Games that are not in the list sit at the end, in
   * the order the counts would have put them.
   */
  logOrder?: string[];
  /**
   * The player's own order for the backlog, as game ids.
   *
   * Kept apart from the library order because the two questions are different:
   * the library is a shelf, the backlog is a plan.
   */
  backlogOrder: string[];
  /**
   * Whether a game added with nothing but a title also waits in the Backlog.
   *
   * Off by default, and the difference matters: with it off, a title with no
   * program is a library game Orbit keeps time for, which is what somebody
   * adding a game they own on a console or in another launcher is after. There
   * is no software to point Orbit at, and the Backlog is a list of things to
   * buy, not a list of things to play.
   */
  syncBacklog?: boolean;
  /** One-time snapshot so new-add-only sync preserves entries from older versions. */
  syncMembershipSeeded?: boolean;
  /**
   * Games put on the Backlog by hand, even when they would otherwise stay in
   * the Library only.
   */
  backlogOn?: string[];
  /**
   * Games taken off the Backlog without being removed from the Library.
   */
  backlogOff?: string[];
  /**
   * Show the Steam Personal Calendar-style upcoming release bottom bar on the
   * Backlog page whenever at least one Backlog game is not yet released.
   * On by default.
   */
  showBacklogCalendar?: boolean;
  /** Whether games are automatically listed in the Journal; on by default for existing libraries. */
  syncJournal?: boolean;
  /** Games manually included in the Journal when synchronization is off. */
  journalOn?: string[];
  /** Games manually removed from the Journal while synchronization is on. */
  journalOff?: string[];
  /** Root folder or drive to check for new game programs. */
  scanPath?: string;
  /**
   * Whether the interface fades in when the app opens. On by default: it is
   * forty-five hundredths of a second, and it covers the moment the library is
   * still arriving. Off for anybody who would rather it simply be there.
   */
  startupAnimation?: boolean;
  /**
   * Music to play behind everything else, made by the app rather than shipped
   * with it. On unless it has been turned off, so that a fresh install is not
   * silent in a way that reads as broken.
   */
  sound?: {
    enabled: boolean;
    /** 0 to 1. */
    volume: number;
    /** Keep playing while another window has the focus. */
    unfocused: boolean;
    /**
     * A music file kept in Orbit's own folder. Empty means the chord the app
     * makes itself, which is the sound a fresh install plays.
     */
    file?: string | null;
  };
  /**
   * Whether the library's own "Jump back in" panel is drawn.
   *
   * On by default, and it can also be turned off from the panel itself, which
   * is where somebody who does not want it will notice it.
   */
  showHero?: boolean;
  /**
   * Whether the music controls sit in the top bar, beside Settings.
   *
   * On by default: a switch for something you can hear belongs where the sound
   * is, not two clicks away.
   */
  topbarMusic?: boolean;
  /** Whether the top bar's controls dance while the music plays. */
  musicBars?: boolean;
  /**
   * Whether the update check also considers pre-releases.
   *
   * Off by default. A pre-release is published by hand and is often there for a
   * reason, but somebody testing one needs the app to be able to see it.
   */
  updatePrerelease?: boolean;
  /**
   * Whether Orbit asks GitHub for a newer release when it opens.
   *
   * One request to a public API, with nothing attached to it. On by default
   * because a build that never says a new version exists is a build nobody
   * updates, but it is a request leaving the machine, so it is a switch.
   */
  updateCheck?: boolean;
  /**
   * What Orbit's own window does while a game is starting and when it closes.
   *
   * Both are deliberate choices rather than conveniences: closing on launch
   * means no time is tracked after that moment, which the setting says out loud.
   */
  window: {
    /** `nothing`, `minimize` or `close`. */
    onLaunch: 'nothing' | 'minimize' | 'tray' | 'close';
    /** `nothing`, `show` or `quit`. */
    onClose: 'nothing' | 'show' | 'quit';
    /**
     * What the close button does. `quit` leaves, `tray` hides.
     *
     * Missing means quit, which is what a library saved before this choice
     * already did. Hiding is only honoured when a tray icon exists.
     */
    onAppClose?: 'quit' | 'tray';
    /** Where the minimise button puts the window. Missing means the taskbar. */
    onMinimize?: 'taskbar' | 'tray';
  };
  /** The wine binary to use when a game does not name one. */
  winePath?: string;
  /**
   * The panel opened with the configured keyboard shortcut or Start+Select.
   *
   * On unless it has been turned off. The replay length is seconds, from 5 to
   * 300, and is what "save the last few seconds" keeps while a game is playing.
   */
  overlay?: {
    enabled?: boolean;
    replay?: boolean;
    seconds?: number;
    /**
     * 720p, 1080p, 1440p, or 4k. Older lighter, normal, and sharper values
     * still read as 720p, 1080p, and 1440p. Missing means 1080p.
     */
    quality?: '720p' | '1080p' | '1440p' | '4k' | 'lighter' | 'normal' | 'sharper';
    /** 30 or 60. Missing means 30. */
    fps?: number;
    /** A soft chime when a picture is saved. On unless turned off. */
    shutter?: boolean;
    /** 0 to 100. Missing means a quiet 40. */
    shutterVolume?: number;
    /**
     * Lengths added beside 30, 45, and 60. Each one shows up in the overlay.
     * 5 to 300 seconds.
     */
    lengths?: number[];
    /** Where the overlay boxes were dragged, how big they were made, and which ones stay up. */
    layout?: Partial<Record<OverlayBoxId, { x: number; y: number; w?: number; h?: number; pinned?: boolean }>>;
    /**
     * Which default arrangement is saved. Missing means the older positions,
     * which are placed again once so the new arrangement shows up.
     */
    layoutRevision?: number;
    /** A small note when a screenshot, recording, or replay is saved. On unless turned off. */
    captureToast?: boolean;
    /** A note in Orbit when a game starts, not when the overlay opens. On unless turned off. */
    readyNotice?: boolean;
    /**
     * Read the FPS and performance numbers while the panel is open. On unless
     * turned off. Reading them is the one thing in the panel that reaches into
     * the desktop, and it is turned off by itself when it is the thing that
     * closed the panel last time.
     */
    liveStats?: boolean;
    /** Boxes the player turned off. Missing means every box is shown. */
    hidden?: OverlayBoxId[];
    /** Optional folders for each capture type. Empty means its folder in Orbit's data directory. */
    screenshotDirectory?: string;
    recordingDirectory?: string;
    replayDirectory?: string;
    /** Empty means the built-in recorder. A path is only a fallback. */
    ffmpeg?: string;
    /**
     * Keyboard shortcut that opens or closes the overlay. Missing means Alt+X;
     * an empty string disables the keyboard shortcut while Start+Select remains.
     */
    openShortcut?: string;
    /** Require an active Orbit game session before opening the overlay. */
    gameOnly?: boolean;
    /** The capture shortcuts for the pad and keyboard. */
    shortcuts?: OverlayShortcuts;
    /** Let capture shortcuts run while the panel is closed; off by default. */
    captureShortcutsOutsideOverlay?: boolean;
    /**
     * How the overlay's own boxes are painted.
     *
     * The overlay sits on top of a game, and how much of the game shows through
     * it is a matter of taste and of what the game looks like behind it: a
     * picture full of text wants a solid box, a dark quiet one can take glass.
     * Three numbers rather than a switch, because "transparent" is a range and
     * not a mode.
     */
    look?: {
      /** 0 to 100. How much of the box's panel is painted. Missing means 88. */
      opacity?: number;
      /** 0 to 40 pixels of blur behind a box. Missing means 0. */
      blur?: number;
      /** 0 to 100. How far the box's corners are rounded. Missing means 55. */
      corners?: number;
    };
  };
  /**
   * Which games back themselves up, and a folder to copy when Orbit cannot
   * find one by looking.
   */
  saves?: {
    auto?: string[];
    dirs?: Record<string, string>;
    /** Where copies are kept. Empty means Orbit's own backups folder. */
    backupRoot?: string;
    /** The Saves list, in the order it was dragged. Games not listed wait at the end. */
    order?: string[];
    /** The cloud page's games, in the order they were dragged. */
    cloudOrder?: string[];
    /** Games left out of the Saves list. They stay in the library, and can be shown again from Saves. */
    hidden?: string[];
    /**
     * Clouds the copies can be sent to. More than one can be connected.
     *
     * `on` missing means that cloud is included. `own` is a remote rclone already
     * had. Orbit does not delete that one. `folder` empty means Orbit.
     * `account` is the email, when the service signed in with one.
     *
     * `cloud` is the older single connection. It is only read when `clouds` is
     * missing, then replaced.
     */
    clouds?: {
      remote: string;
      provider: string;
      own: boolean;
      folder?: string;
      on?: boolean;
      account?: string;
    }[];
    /** After a backup, send to the clouds that are included. */
    cloudAuto?: boolean;
    /** Games left out of the cloud backup. A game can still be sent on its own. */
    cloudSkip?: string[];
    cloud?: {
      remote: string;
      provider: string;
      own: boolean;
      auto?: boolean;
      folder?: string;
      skip?: string[];
    };
  };
}
