import { Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Game, GameFacts, GameSuggestion, HltbData, HltbGameDetails, HltbSuggestion, PlanPlatform } from '../../types';
import { fetchFacts, knownGames, searchGames } from '../../services/metadata';
import { fetchHltb, fetchHltbDetails, searchHltbGames } from '../../services/hltb';
import { cn } from '../../utils/cn';
import { HltbPlanPage } from './HltbPlanPage';
import { PlanPage } from './PlanPage';

/** What the dialog hands back when a game is put on the list. */
export interface PlanPick {
  name: string;
  /** The store's id, when the game was picked from its suggestions. */
  appId?: number;
  coverUrl?: string | null;
  /**
   * What the page already loaded. Adding with these is instant: the store is
   * not asked a second time for what is on the screen.
   */
  facts?: GameFacts;
  hltb?: HltbData;
  platform?: PlanPlatform;
  nonSteamDetails?: Partial<HltbGameDetails>;
}

/**
 * How long typing has to stop before the store is asked.
 *
 * Short on purpose. Every keystroke is not worth a request, but this sits
 * behind a cache that answers instantly for a name already searched, and a
 * late answer from an earlier question is dropped rather than painted, so the
 * wait can be the beat between words rather than the pause the store used to
 * be given.
 */
const WAIT = 170;
const HLTB_WAIT = 500;
const titleKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

type PlanSearchResult =
  | { key: string; source: 'steam'; name: string; suggestion: GameSuggestion }
  | { key: string; source: 'hltb'; name: string; suggestion: HltbSuggestion };

type ChosenResult =
  | { source: 'steam'; suggestion: GameSuggestion }
  | { source: 'hltb'; suggestion: HltbSuggestion };

/**
 * Planning a game: a search, then the game's own page in the same window.
 *
 * Suggestions are remembered by the service, a suggestion being pointed at is
 * looked up before it is clicked, and what the page gathered travels with the
 * game when it is added, so nothing is asked of the store twice.
 */
export function PlanDialog({
  games,
  initialQuery = '',
  initialGame,
  onAdd,
  onEnrichExisting,
  onClose,
}: {
  /** Everything already known, so a game cannot be planned twice by accident. */
  games: Game[];
  /**
   * A name to open on. The Backlog's own search box hands its text over, so a
   * game that could not be found on the page is a keystroke from being looked
   * up in the store rather than typed again.
   */
  initialQuery?: string;
  /** Open an existing Backlog entry directly on its catalogue information page. */
  initialGame?: Game;
  onAdd: (pick: PlanPick) => Promise<void> | void;
  onEnrichExisting?: (gameId: string, details: Partial<HltbGameDetails>) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<GameSuggestion[]>([]);
  const [hltbResults, setHltbResults] = useState<HltbSuggestion[]>([]);
  const [hltbLooking, setHltbLooking] = useState(false);
  const [hltbError, setHltbError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  /** The suggestion whose own page is open, if one is. */
  const [chosen, setChosen] = useState<ChosenResult | null>(() => {
    const appId = initialGame?.meta?.steamAppId;
    return initialGame && appId
      ? { source: 'steam', suggestion: { appId, name: initialGame.meta?.name || initialGame.title, coverUrl: initialGame.meta?.coverUrl ?? null } }
      : null;
  });
  /** The row the keyboard is on, as a number in the results. */
  const [at, setAt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Which question is the current one.
   *
   * Answers do not always come back in the order they were asked for, and a
   * slow reply to a name half-typed must not replace the list for the name on
   * screen. Only the reply to the latest question is painted.
   */
  const asked = useRef(0);
  const initialCatalogueAttempt = useRef(false);

  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Open with the cursor already in the field: the only thing this panel is
  // for is typing a name.
  useEffect(() => {
    field.current?.focus();
  }, []);

  useEffect(() => {
    const text = query.trim();
    setHltbResults([]);
    setHltbLooking(false);
    setHltbError(null);
    if (text.length < 2) {
      asked.current += 1;
      setResults([]);
      setLooking(false);
      return;
    }
    setHltbLooking(true);
    const now = ++asked.current;
    const lookupHltb = () => {
      void searchHltbGames(text)
        .then((found) => {
          if (asked.current === now) setHltbResults(found);
        })
        .catch(() => {
          if (asked.current === now) {
            setHltbResults([]);
            setHltbError('HowLongToBeat is not answering. You can still add a game as typed.');
          }
        })
        .finally(() => {
          if (asked.current === now) setHltbLooking(false);
        });
    };

    const ready = knownGames(text);
    if (ready) {
      setResults(ready);
      setAt(0);
      setLooking(false);
      const hltbTimer = window.setTimeout(lookupHltb, HLTB_WAIT);
      return () => window.clearTimeout(hltbTimer);
    }

    setLooking(true);
    const steamTimer = window.setTimeout(() => {
      void searchGames(text)
        .then((found) => {
          if (asked.current !== now) return;
          setResults(found);
          setAt(0);
        })
        .catch(() => {
          if (asked.current === now) setResults([]);
        })
        .finally(() => {
          if (asked.current === now) setLooking(false);
        });
    }, WAIT);
    // Search HLTB only after typing settles: it is the second full catalogue
    // request, not the separate single-game timing lookup.
    const hltbTimer = window.setTimeout(lookupHltb, HLTB_WAIT);
    return () => {
      window.clearTimeout(steamTimer);
      window.clearTimeout(hltbTimer);
    };
  }, [query]);

  useEffect(() => {
    if (!initialGame || initialGame.meta?.steamAppId || chosen || initialCatalogueAttempt.current) return;
    initialCatalogueAttempt.current = true;
    let current = true;
    void searchHltbGames(initialGame.title).then((found) => {
      if (!current || chosen) return;
      const normalized = titleKey(initialGame.title);
      const match = found.find((item) => titleKey(item.name) === normalized)
        ?? found.find((item) => titleKey(item.name).includes(normalized) || normalized.includes(titleKey(item.name)));
      if (match) setChosen({ source: 'hltb', suggestion: match });
    }).catch(() => undefined);
    return () => { current = false; };
  }, [initialGame?.id, chosen]);

  // Escape leaves the search. On a game's page the page owns the key, because
  // it has a lightbox and a way back to answer to first.
  useEffect(() => {
    if (chosen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chosen, onClose]);

  /** Every title Orbit already holds, for spotting a game planned twice. */
  const held = useMemo(
    () => new Set(games.map((game) => game.title.trim().toLowerCase())),
    [games],
  );
  const isHeld = (name: string) => held.has(name.trim().toLowerCase());

  /**
   * Ask about a suggestion before it is clicked.
   *
   * Pointing at a game is the strongest hint there is that it is about to be
   * opened, and both answers are cached by their services: the page then opens
   * on times and store details instead of three skeletons. Failures are nobody's
   * business here - the page will say so itself if it has to.
   */
  const warm = (suggestion: GameSuggestion) => {
    void fetchFacts(suggestion.appId).catch(() => undefined);
    void fetchHltb(suggestion.name).catch(() => undefined);
  };

  const add = async (pick: PlanPick) => {
    if (adding) return;
    setAdding(true);
    setError(null);
    try {
      await onAdd({ ...pick, platform: pick.platform ?? (pick.appId ? 'Steam' : 'Other') });
      onClose();
    } catch (failed) {
      setError(failed instanceof Error ? failed.message : String(failed));
      setAdding(false);
    }
  };

  const typed = query.trim();
  const displayResults = useMemo(() => {
    const steamRows: PlanSearchResult[] = results.map((suggestion) => ({
      key: `steam-${suggestion.appId}`,
      source: 'steam',
      name: suggestion.name,
      suggestion,
    }));
    const steamNames = new Set(results.map((suggestion) => titleKey(suggestion.name)));
    const hltbRows: PlanSearchResult[] = hltbResults
      .filter((suggestion) => !steamNames.has(titleKey(suggestion.name)))
      .map((suggestion) => ({
        key: `hltb-${suggestion.id}`,
        source: 'hltb',
        name: suggestion.name,
        suggestion,
      }));
    const relevance = (name: string) => {
      const candidate = titleKey(name);
      const search = titleKey(typed);
      if (candidate === search) return 0;
      if (candidate.startsWith(search) || search.startsWith(candidate)) return 1;
      if (candidate.includes(search) || search.includes(candidate)) return 2;
      return 3;
    };
    return [...steamRows, ...hltbRows].sort((a, b) =>
      relevance(a.name) - relevance(b.name) || (a.source === b.source ? 0 : a.source === 'hltb' ? -1 : 1),
    );
  }, [results, hltbResults, typed]);

  const selectSearchResult = (result: PlanSearchResult) => {
    if (result.source === 'steam') {
      warm(result.suggestion);
      setChosen({ source: 'steam', suggestion: result.suggestion });
    } else {
      void fetchHltbDetails(result.suggestion.id).catch(() => undefined);
      setChosen({ source: 'hltb', suggestion: result.suggestion });
    }
  };

  useEffect(() => {
    setAt((current) => Math.min(current, Math.max(0, displayResults.length - 1)));
  }, [displayResults.length]);

  /** Asks for a row's page before it is clicked. */
  const warmRow = (result: PlanSearchResult) => {
    if (result.source === 'steam') warm(result.suggestion);
    else void fetchHltbDetails(result.suggestion.id).catch(() => undefined);
  };

  const step = (by: number) => {
    if (displayResults.length === 0) return;
    const next = (at + by + displayResults.length) % displayResults.length;
    setAt(next);
    warmRow(displayResults[next]);
    list.current?.querySelector<HTMLElement>(`[data-plan-row="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const searching = looking || hltbLooking;

  return createPortal(
    <div
      data-overlay-hit="1"
      className="modal-backdrop-enter orbit-modal-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={chosen ? `About ${chosen.suggestion.name}` : 'Plan a game'}
        className="modal-panel-enter orbit-modal orbit-plan flex flex-col overflow-hidden"
      >
        {chosen?.source === 'steam' ? (
          <PlanPage
            key={`steam-${chosen.suggestion.appId}`}
            suggestion={chosen.suggestion}
            adding={adding}
            alreadyAdded={isHeld(chosen.suggestion.name)}
            onAdd={(pick) => void add(pick)}
            onClose={onClose}
            onBack={() => setChosen(null)}
          />
        ) : chosen ? (
          <HltbPlanPage
            key={`hltb-${chosen.suggestion.id}`}
            suggestion={chosen.suggestion}
            adding={adding}
            alreadyAdded={isHeld(chosen.suggestion.name)}
            onAdd={(details) => void add({
              name: chosen.suggestion.name,
              platform: 'Other',
              coverUrl: chosen.suggestion.coverUrl,
              hltb: chosen.suggestion.hltb,
              nonSteamDetails: details,
            })}
            onEnriched={initialGame ? (details) => onEnrichExisting?.(initialGame.id, details) : undefined}
            onBack={() => setChosen(null)}
            onClose={onClose}
          />
        ) : (
          <>
            <div className="orbit-modal-head">
              <div>
                <h2 className="orbit-modal-title">Plan a game</h2>
                <p className="orbit-modal-sub">Any game you mean to play, whether or not you own it.</p>
              </div>
              <button type="button" className="orbit-modal-x" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
            </div>

            <div className="orbit-plan-search">
              <input
                ref={field}
                className="orbit-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    step(event.key === 'ArrowDown' ? 1 : -1);
                  } else if (event.key === 'Enter') {
                    event.preventDefault();
                    if (displayResults[at]) selectSearchResult(displayResults[at]);
                    else if (typed) void add({ name: typed });
                  }
                }}
                placeholder="Name of a game"
                spellCheck={false}
                aria-label="Search for a game to plan"
              />
            </div>

            <div className="orbit-plan-list">
              {hltbError && <p role="status" className="orbit-setnote">{hltbError}</p>}
              {typed.length >= 2 && displayResults.length === 0 && (
                <p className="orbit-setnote">{searching ? 'Searching' : `No store lists “${typed}”. You can add it as typed and fill in the details later.`}</p>
              )}
              <ul ref={list}>
                {displayResults.map((result, index) => (
                  <li
                    key={result.key}
                    data-plan-row={index}
                    className={cn('orbit-plan-row', at === index && 'is-at')}
                    onMouseEnter={() => {
                      setAt(index);
                      warmRow(result);
                    }}
                  >
                    <button type="button" onClick={() => selectSearchResult(result)} onFocus={() => setAt(index)} disabled={adding}>
                      <span className={cn('orbit-plan-art', result.source === 'hltb' && 'is-upright')}>
                        {result.suggestion.coverUrl && <img src={result.suggestion.coverUrl} alt="" loading="lazy" />}
                      </span>
                      <span className="min-w-0">
                        <b>{result.name}</b>
                        <small>{resultNote(result, isHeld(result.name))}</small>
                      </span>
                    </button>
                    {!isHeld(result.name) && (result.source === 'steam' ? (
                      <button
                        type="button"
                        className="orbit-iconbtn"
                        onClick={() => void add({ name: result.name, appId: result.suggestion.appId, coverUrl: result.suggestion.coverUrl })}
                        disabled={adding}
                        title="Add without opening it"
                        aria-label={`Add ${result.name} without opening it`}
                      >
                        <Plus className="size-4" strokeWidth={1.5} />
                      </button>
                    ) : (
                      <button type="button" className="orbit-btn-plain" tabIndex={-1} onClick={() => selectSearchResult(result)}>Details</button>
                    ))}
                  </li>
                ))}
              </ul>
            </div>

            <footer className="orbit-modal-foot orbit-edit-footer">
              <span className={cn('mr-auto', error ? 'orbit-setproblem' : 'orbit-setnote')} role={error ? 'alert' : undefined}>
                {error ?? (typed && isHeld(typed) ? `“${typed}” is already in Orbit.` : '')}
              </span>
              <button type="button" className="orbit-btn-plain" onClick={onClose}>Cancel</button>
              <button type="button" className="orbit-btn-solid" onClick={() => void add({ name: typed, platform: 'Other' })} disabled={adding || !typed || isHeld(typed)}>
                {adding ? 'Adding' : 'Add as typed'}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The line under a result: whether it is here already, and how long it is. */
function resultNote(result: PlanSearchResult, held: boolean): string {
  if (held) return 'Already in Orbit';
  if (result.source === 'steam') return 'Steam';
  const hours = result.suggestion.hltb.main;
  return hours > 0 ? `HowLongToBeat, ${hours} h for the story` : 'HowLongToBeat';
}
