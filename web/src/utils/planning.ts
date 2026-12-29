import type { Game, HltbGameDetails, MetaData } from '../types';
import type { PlanPick } from '../components/plan/PlanDialog';
import { hashHue, uid } from './format';

/** Facts about a game that has none yet. */
const BLANK: MetaData = { summary: '', genres: [], developer: '', releaseYear: null, rating: null };

const yearIn = (text: string | null | undefined): number | null =>
  Number(text?.match(/\b(?:19|20)\d{2}\b/)?.[0]) || null;

/** Whether a date as a store writes it is still to come. */
function isAhead(date: string): boolean {
  return Date.parse(date) > Date.now() || (yearIn(date) ?? 0) > new Date().getFullYear();
}

function metaFor(title: string, { appId, coverUrl, facts, nonSteamDetails: found }: PlanPick): MetaData | undefined {
  if (facts) {
    return {
      ...BLANK,
      name: facts.name || title,
      summary: facts.summary,
      genres: facts.genres,
      developer: facts.developer ?? '',
      releaseYear: facts.releaseYear,
      releaseDate: facts.releaseDate ?? null,
      comingSoon: facts.comingSoon,
      coverUrl: facts.portraitUrl ?? coverUrl ?? null,
      headerUrl: facts.headerUrl ?? facts.heroUrl ?? null,
      steamAppId: appId ?? null,
      source: 'steam',
    };
  }
  if (found) {
    return {
      ...BLANK,
      name: title,
      summary: found.description || found.wikipediaSummary || '',
      genres: found.genres ?? [],
      developer: found.developers?.join(', ') ?? '',
      releaseYear: yearIn(found.releaseDate),
      releaseDate: found.releaseDate ?? null,
      comingSoon: Boolean(found.releaseDate && isAhead(found.releaseDate)),
      coverUrl: coverUrl ?? null,
      headerUrl: null,
    };
  }
  if (appId || coverUrl) {
    return { ...BLANK, coverUrl: coverUrl ?? null, headerUrl: null, steamAppId: appId ?? null, source: 'steam' };
  }
  return undefined;
}

/** A game someone means to play and does not own yet, or null without a name. */
export function plannedGame(pick: PlanPick): Game | null {
  const title = pick.name.trim();
  if (!title) return null;
  const meta = metaFor(title, pick);
  return {
    id: uid(),
    title,
    launch: { kind: 'none' },
    exePath: null,
    installDir: null,
    drive: '',
    sizeBytes: 0,
    sizeGb: 0,
    status: 'backlog',
    favorite: false,
    manualPlaySecs: 0,
    playSecs: 0,
    lastPlayed: null,
    addedAt: new Date().toISOString(),
    notes: '',
    hue: hashHue(title),
    coverPath: null,
    planned: true,
    planPlatform: pick.platform ?? 'Steam',
    ...(meta ? { meta } : {}),
    ...(pick.hltb ? { hltb: pick.hltb } : {}),
    sessionCount: 0,
    longestSecs: 0,
    running: false,
    companions: [],
  };
}

/** A game's facts with some of them replaced. What is not named is kept. */
export function patchMeta(game: Game, patch: Partial<MetaData>): MetaData {
  return { ...BLANK, ...game.meta, ...patch };
}

/** What a catalogue page adds to a game already on the list. */
export function enrichedMeta(game: Game, details: Partial<HltbGameDetails>): MetaData {
  const { meta } = game;
  const releaseDate = details.releaseDate ?? meta?.releaseDate ?? null;
  return {
    ...patchMeta(game, {}),
    summary: meta?.summary || details.description || details.wikipediaSummary || '',
    genres: meta?.genres?.length ? meta.genres : details.genres ?? [],
    developer: meta?.developer || details.developers?.join(', ') || '',
    releaseYear: meta?.releaseYear ?? yearIn(releaseDate),
    releaseDate,
    comingSoon: releaseDate ? isAhead(releaseDate) : meta?.comingSoon,
  };
}
