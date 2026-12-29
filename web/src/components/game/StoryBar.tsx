import { RefreshCw } from 'lucide-react';
import type { Game } from '../../types';
import { fmtMinutes } from '../../utils/format';
import { HltbExtraEstimate } from './HltbExtraEstimate';

/** Where the player is in the story, in one sentence. */
function storyLine(playedHours: number, main: number, everything: number): string {
  if (playedHours <= 0) return `About ${main} h for the story`;
  if (playedHours < main) return `About ${Math.max(1, Math.round(main - playedHours))} h left of the story`;
  if (playedHours < everything) return 'Past the length of the story';
  return 'Longer than most people need for everything';
}

/**
 * The time played along the length of the game.
 *
 * The bar is as long as everything there is to do, with a mark where the story
 * ends, so one glance answers both "how far am I" and "how much is there".
 */
export function StoryBar({ game, liveSecs, busy, error, onLookUp }: { game: Game; liveSecs: number; busy: boolean; error: string | null; onLookUp: () => void }) {
  const played = (game.playSecs + liveSecs) / 3600;
  const main = game.hltb?.main ?? 0;
  const extra = game.hltb?.mainExtra ?? 0;
  const everything = Math.max(main, extra, game.hltb?.completionist ?? 0);
  return (
    <div className="orbit-storybar">
      <div className="orbit-section-head">
        <h2>Story</h2>
        <button type="button" className="orbit-btn-plain" onClick={onLookUp} disabled={busy}>
          <RefreshCw className={`size-4 ${busy ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          {busy ? 'Looking up' : main > 0 ? 'Look up length' : 'Find its length'}
        </button>
      </div>
      {main > 0 ? (
        <>
          <p>{storyLine(played, main, everything)}</p>
          <div className="orbit-storybar-track" role="img" aria-label={`${fmtMinutes(played * 60)} played. The story takes ${main} hours, everything takes ${everything}.`}>
            <i style={{ width: `${Math.min(100, (played / everything) * 100)}%` }} />
            <span style={{ left: `${(main / everything) * 100}%` }}>Story {main} h</span>
            {everything > main * 1.3 && <span className="is-end">Everything {everything} h</span>}
          </div>
          <HltbExtraEstimate hours={extra} className="orbit-storybar-extra" />
          {game.hltb?.source === 'estimate' && <p className="orbit-quiet">These times are estimates. The real ones need the desktop app.</p>}
        </>
      ) : (
        <p className="orbit-quiet">Orbit has not found how long this one takes.</p>
      )}
      {error && <p className="orbit-error-line">{error}</p>}
    </div>
  );
}
