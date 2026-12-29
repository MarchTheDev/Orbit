import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameFacts, GameSuggestion, HltbData } from '../../types';
import { fetchFacts } from '../../services/metadata';
import { fetchHltb } from '../../services/hltb';
import { openExternal } from '../../services/desktop';
import { parseRequirements, storageOf, withoutStorage } from '../../utils/requirements';
import { PlanFrame, PlanLength, PlanSection } from './PlanParts';

/**
 * What a game is, before it is anyone's to play.
 *
 * A plan used to be decided from a row of thumbnails. This page is the other
 * half of that decision: what the game is, who made it, what it costs, how
 * players received it, its stills and trailers, and - first, because a plan is
 * decided by length - how long it takes. It is drawn inside the planning
 * dialog's frame rather than in one of its own, so choosing a game widens the
 * same panel rather than stacking a second window over the first.
 *
 * Nothing here is fetched twice: the store and HowLongToBeat are remembered by
 * the services, so coming back to a game already looked at paints at once. And
 * when this page was reached from a suggestion, its own name and picture are
 * already known, which is what it opens on while the rest arrives.
 */
export function PlanPage({
  suggestion,
  adding,
  alreadyAdded = false,
  onAdd,
  onClose,
  onBack,
}: {
  /** The game this page opened on: app id, name and a small picture. */
  suggestion: GameSuggestion;
  /** True while the add it asked for is being written. */
  adding: boolean;
  alreadyAdded?: boolean;
  /**
   * Put this game on the list. The facts and times already on screen travel
   * with it, so adding is instant instead of asking the store the same
   * questions all over again.
   */
  onAdd: (pick: { name: string; appId: number; coverUrl: string | null; facts?: GameFacts; hltb?: HltbData }) => void;
  onClose: () => void;
  /** Back to the search this page was opened from. */
  onBack: () => void;
}) {
  const [facts, setFacts] = useState<GameFacts | null>(null);
  /** True when the wide artwork guessed from the app id was not there. */
  const [headerFailed, setHeaderFailed] = useState(false);
  const [factsError, setFactsError] = useState<string | null>(null);
  const [loadingFacts, setLoadingFacts] = useState(true);
  const [hltb, setHltb] = useState<HltbData | null>(null);
  const [loadingHltb, setLoadingHltb] = useState(true);
  /** The open still, as its number in the rail. */
  const [shot, setShot] = useState<number | null>(null);
  /** The trailer that is playing, as its number in the list. */
  const [showing, setShowing] = useState(0);
  /** How far the long text is let run: false means only the opening. */
  const [more, setMore] = useState(false);

  /**
   * Load everything the page shows, all in flight at once. The store facts
   * take the app id; the times take the name, and the suggestion's name is
   * already the store's own, so neither waits on the other.
   */
  const load = useCallback(() => {
    let live = true;
    setLoadingFacts(true);
    setLoadingHltb(true);
    setFactsError(null);
    void fetchFacts(suggestion.appId)
      .then((found) => {
        if (!live) return;
        setFacts(found);
      })
      .catch((error: unknown) => {
        if (!live) return;
        setFactsError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (live) setLoadingFacts(false);
      });
    void fetchHltb(suggestion.name)
      .then((times) => {
        if (live) setHltb(times);
      })
      .catch(() => {
        /* No times is information too: the row just reads quieter. */
      })
      .finally(() => {
        if (live) setLoadingHltb(false);
      });
    return () => {
      live = false;
    };
  }, [suggestion.appId, suggestion.name]);

  useEffect(() => load(), [load]);

  // Escape closes the lightbox first, then the page; the arrows step through
  // the stills while one is open. Where a page was opened from a search, going
  // back to it is what leaving means, so the same key does that.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (shot !== null) {
          setShot(null);
          event.stopImmediatePropagation();
        } else {
          onBack();
        }
        return;
      }
      if (shot === null || !facts) return;
      if (event.key === 'ArrowRight') setShot((shot + 1) % facts.screenshots.length);
      if (event.key === 'ArrowLeft') setShot((shot + facts.screenshots.length - 1) % facts.screenshots.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, shot, facts]);

  const title = facts?.name || suggestion.name;
  /**
   * The banner before the store has answered.
   *
   * A search suggestion carries the store's little capsule, which is a wide
   * strip at a quarter of the width this banner is drawn at. Every Steam app
   * has a proper header at a predictable address, so that is asked for first:
   * a sharp picture now, rather than a stretched one until the page arrives.
   * A wrong guess is a stray URL and a broken image, so it falls back quietly.
   */
  const guessed = suggestion.appId
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${suggestion.appId}/header.jpg`
    : null;
  const banner =
    facts?.heroUrl ?? facts?.headerUrl ?? (headerFailed ? suggestion.coverUrl : (guessed ?? suggestion.coverUrl));
  const playable = (facts?.movies ?? []).filter((movie) => movie.mp4 || movie.webm);
  const trailer = playable[Math.min(showing, playable.length - 1)];
  const reviews = facts?.reviews ?? null;
  const description = facts?.description ?? '';
  const longEnough = description.length > 700;

  // What runs it, read as rows rather than as the wall of text the store
  // sends. The room it takes is lifted out of those rows and shown on its own,
  // because it is the one number a plan is checked against a full disk with.
  const requirements = useMemo(() => parseRequirements(facts?.pcMinimum ?? ''), [facts?.pcMinimum]);
  const storage = storageOf(requirements);
  const specs = withoutStorage(requirements);

  const rows = [
    reviews && { label: 'Reviews', value: `${reviews.summary}, ${reviews.percent}% of ${reviews.total.toLocaleString()} are positive` },
    facts?.publisher && facts.publisher !== facts.developer && { label: 'Publisher', value: facts.publisher },
    storage && { label: 'Takes up', value: `${storage.size}, ${storage.note || 'before updates and extras'}` },
    ...specs,
  ].filter((row): row is { label: string; value: string } => Boolean(row));

  const step = (by: number) => {
    if (shot !== null && facts) setShot((shot + by + facts.screenshots.length) % facts.screenshots.length);
  };

  const picture = shot !== null ? facts?.screenshots[shot] : undefined;
  const lightbox = picture && createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-10" onClick={() => setShot(null)}>
      <img src={picture.full} alt={`${title}, picture ${(shot ?? 0) + 1}`} className="max-h-full max-w-full rounded-lg object-contain" onClick={(event) => { event.stopPropagation(); step(1); }} />
      <button type="button" className="orbit-iconbtn absolute right-4 top-4 text-white" onClick={() => setShot(null)} aria-label="Close"><X className="size-4" /></button>
    </div>,
    document.body,
  );

  return (
    <PlanFrame
      title={title}
      picture={banner}
      onPictureError={() => setHeaderFailed(true)}
      line={[facts?.developer, facts?.releaseDate, facts?.genres.slice(0, 3).join(', ')]}
      source="Details from Steam and HowLongToBeat"
      adding={adding}
      alreadyAdded={alreadyAdded}
      extra={facts?.homepage && (
        <button type="button" className="orbit-btn-plain" onClick={() => void openExternal(facts.homepage ?? '')}>Website</button>
      )}
      onAdd={() => onAdd({
        name: title,
        appId: suggestion.appId,
        coverUrl: facts?.portraitUrl ?? suggestion.coverUrl,
        facts: facts ?? undefined,
        hltb: hltb ?? undefined,
      })}
      onBack={onBack}
      onClose={onClose}
    >
      {factsError && (
        <div>
          <p className="orbit-setproblem">The store page could not be read: {factsError}</p>
          <button type="button" className="orbit-btn-solid" onClick={load}>Try again</button>
        </div>
      )}
      <PlanLength hltb={hltb} loading={loadingHltb} />
      {loadingFacts && !facts && <p className="orbit-setnote">Reading the store page</p>}
      {(facts?.summary || description) && (
        <PlanSection title="What it is">
          <p className="orbit-prose">{facts?.summary}</p>
          {description && description !== facts?.summary && (more || !longEnough) && <p className="orbit-prose mt-3">{description}</p>}
          {longEnough && (
            <button type="button" className="orbit-btn-plain orbit-flush" onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read all of it'}</button>
          )}
        </PlanSection>
      )}
      {trailer && (
        <PlanSection title="Trailer">
          <video key={trailer.mp4 ?? trailer.webm} src={trailer.mp4 ?? trailer.webm ?? undefined} poster={trailer.thumbnail || undefined} controls preload="metadata" />
          {playable.length > 1 && (
            <div className="orbit-setchips mt-3">
              {playable.map((movie, index) => (
                <button key={movie.name || index} type="button" aria-pressed={movie === trailer} onClick={() => setShowing(index)}>{movie.name || `Trailer ${index + 1}`}</button>
              ))}
            </div>
          )}
        </PlanSection>
      )}
      {!!facts?.screenshots.length && (
        <PlanSection title="Pictures">
          <div className="orbit-plan-shots">
            {facts.screenshots.slice(0, 6).map((still, index) => (
              <button key={still.full} type="button" onClick={() => setShot(index)} aria-label={`Open picture ${index + 1}`}>
                <img src={still.thumb} alt="" loading="lazy" />
                {index === 5 && facts.screenshots.length > 6 && <span>{facts.screenshots.length - 5} more</span>}
              </button>
            ))}
          </div>
        </PlanSection>
      )}
      {(rows.length > 0 || facts?.pcMinimum) && (
        <PlanSection title="Good to know">
          <dl className="orbit-rows">
            {rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
          </dl>
          {facts?.pcMinimum && specs.length === 0 && <p className="orbit-prose">{facts.pcMinimum}</p>}
        </PlanSection>
      )}
      {lightbox}
    </PlanFrame>
  );
}
