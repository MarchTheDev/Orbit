import { useEffect, useState } from 'react';
import type { HltbGameDetails, HltbSuggestion } from '../../types';
import { fetchHltbDetails } from '../../services/hltb';
import { fetchNonSteamFacts } from '../../services/nonSteam';
import { openExternal } from '../../services/desktop';
import { PlanFrame, PlanLength, PlanSection } from './PlanParts';

const HLTB_GAME_URL = 'https://howlongtobeat.com/game/';

/** A non-Steam catalogue entry, reviewed before it is put on the Backlog. */
export function HltbPlanPage({
  suggestion,
  adding,
  alreadyAdded,
  onAdd,
  onEnriched,
  onBack,
  onClose,
}: {
  suggestion: HltbSuggestion;
  adding: boolean;
  alreadyAdded: boolean;
  onAdd: (details?: HltbGameDetails) => void;
  onEnriched?: (details: Partial<HltbGameDetails>) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<HltbGameDetails | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    // Show the catalogue's own description as soon as it arrives. Wikidata is
    // optional enrichment and can be slow or unavailable; it must not hold up
    // the HLTB page while a separate public service responds.
    const hltb = fetchHltbDetails(suggestion.id);
    const external = fetchNonSteamFacts(suggestion.name);
    void hltb
      .then((result) => {
        if (!current) return;
        setDetails(result);
        setLoading(false);
        void external.then((facts) => {
          if (!current) return;
          const combined: HltbGameDetails = {
            ...result,
            ...facts,
            releaseDate: normalizeReleaseDate(result.releaseDate || facts.releaseDate || null),
            developers: result.developers?.length ? result.developers : facts.developers,
            publishers: result.publishers?.length ? result.publishers : facts.publishers,
            genres: result.genres?.length ? result.genres : facts.genres,
          };
          setDetails(combined);
          onEnriched?.(combined);
        });
      })
      .catch(() => {
        if (current) {
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => { current = false; };
  }, [suggestion.id]);

  const facts = [
    { label: 'Released', value: details?.releaseDate ? formatRelease(details.releaseDate) : '' },
    { label: 'Elsewhere', value: details?.releaseRegions?.map(formatRelease).join(', ') ?? '' },
    { label: 'Publisher', value: details?.publishers?.join(', ') ?? '' },
    { label: 'Genre', value: details?.genres?.join(', ') ?? '' },
    { label: 'Plays on', value: details?.platforms.join(', ') ?? '' },
  ].filter((fact) => fact.value);

  return (
    <PlanFrame
      title={suggestion.name}
      picture={suggestion.coverUrl}
      upright
      line={[
        details?.developers?.join(', '),
        details?.releaseDate && isUpcoming(details.releaseDate) ? `out ${formatRelease(details.releaseDate)}` : null,
      ]}
      source="Details from HowLongToBeat and Wikipedia"
      adding={adding}
      alreadyAdded={alreadyAdded}
      onAdd={() => onAdd(details ?? undefined)}
      onBack={onBack}
      onClose={onClose}
    >
      <PlanLength hltb={suggestion.hltb} loading={false} />
      <PlanSection title="What it is">
        <p className="orbit-prose whitespace-pre-line">
          {details?.description || details?.wikipediaSummary
            || (loading ? 'Looking it up' : loadError ? 'The description could not be loaded.' : 'HowLongToBeat has no description of this one.')}
        </p>
        <button type="button" className="orbit-btn-plain orbit-flush" onClick={() => void openExternal(`${HLTB_GAME_URL}${suggestion.id}`)}>
          Read on HowLongToBeat
        </button>
      </PlanSection>
      {facts.length > 0 && (
        <dl className="orbit-rows">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      )}
    </PlanFrame>
  );
}

function normalizeReleaseDate(value: string | null): string | null {
  if (!value) return null;
  if (/^\d{9,13}$/.test(value)) {
    const numeric = Number(value);
    const date = new Date(numeric < 1_000_000_000_000 ? numeric * 1000 : numeric);
    return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
  }
  return value;
}

function releaseTimestamp(value: string): number {
  if (/^\d{9,13}$/.test(value)) {
    const numeric = Number(value);
    return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  }
  return Date.parse(value);
}

function formatRelease(value: string): string {
  const date = new Date(releaseTimestamp(value));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

function isUpcoming(value: string): boolean {
  const timestamp = releaseTimestamp(value);
  const year = Number(value.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  return (Number.isFinite(timestamp) && timestamp > Date.now()) || year > new Date().getFullYear();
}
