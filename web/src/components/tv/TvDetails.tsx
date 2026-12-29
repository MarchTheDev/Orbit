import type { Game } from '../../types';
import { PROTON_TIERS } from '../../data/protonTiers';
import { statusLabel } from '../../data/status';
import { START_LABELS, startOf } from '../../utils/libraryQuery';
import { fmtBytes, fmtDate, fmtMinutes } from '../../utils/format';
import { desktopOs } from '../../utils/platform';
import { reportOf } from '../../utils/protonDb';
import { StarInput } from '../ui/Stars';
import { TvPlay } from './TvPlay';

type Fact = [label: string, value: string | null | undefined | false];

function Facts({ title, rows }: { title: string; rows: Fact[] }) {
  const known = rows.filter((row): row is [string, string] => Boolean(row[1]));
  if (known.length === 0) return null;
  return (
    <section>
      <h2 className="orbit-title-2">{title}</h2>
      <dl>
        {known.map(([label, value]) => (
          <div key={label} className="orbit-factrow"><dt>{label}</dt><dd><b>{value}</b></dd></div>
        ))}
      </dl>
    </section>
  );
}

const hours = (value: number | null | undefined) => (value ? `${value} h` : null);

/** One game, at a size that reads from a sofa. */
export function TvDetails({
  game,
  running,
  onPlay,
  onStop,
  onEdit,
  onFavourite,
  onRate,
  onBack,
}: {
  game: Game;
  running: boolean;
  onPlay: () => void;
  onStop: () => void;
  onEdit: () => void;
  onFavourite: () => void;
  onRate: (myRating: number) => void;
  onBack: () => void;
}) {
  const report = desktopOs() === 'linux' ? reportOf(game) : null;
  const earned = game.achievements?.filter((achievement) => achievement.unlocked).length ?? 0;
  return (
    <div className="orbit-tv-game" data-tv-scroll="">
      <h1>{game.title}</h1>
      <p className="orbit-tv-line">{[game.meta?.developer, game.meta?.releaseYear, game.meta?.genres?.slice(0, 3).join(', ')].filter(Boolean).join(', ')}</p>
      <div className="orbit-tv-actions">
        <TvPlay running={running} onPlay={onPlay} onStop={onStop} />
        <button type="button" onClick={onFavourite} aria-pressed={game.favorite}>{game.favorite ? 'Remove from favorites' : 'Add to favorites'}</button>
        <button type="button" onClick={onEdit}>Edit</button>
        <button type="button" onClick={onBack}>Back</button>
      </div>
      <StarInput rating={game.myRating ?? 0} onRate={onRate} />
      {game.meta?.summary && <p className="orbit-tv-summary">{game.meta.summary}</p>}
      <div className="orbit-tv-facts">
        <Facts
          title="Your time"
          rows={[
            ['Played', game.playSecs > 0 ? fmtMinutes(game.playSecs / 60) : 'Not yet'],
            ['Last played', game.lastPlayed && fmtDate(game.lastPlayed)],
            ['Sessions', game.sessionCount > 0 && String(game.sessionCount)],
            ['Longest session', game.longestSecs > 0 && fmtMinutes(game.longestSecs / 60)],
            ['Achievements', game.achievements?.length ? `${earned} of ${game.achievements.length}` : null],
          ]}
        />
        <Facts
          title="How long it takes"
          rows={[
            ['Main story', hours(game.hltb?.main)],
            ['Story and extras', hours(game.hltb?.mainExtra)],
            ['Everything', hours(game.hltb?.completionist)],
          ]}
        />
        <Facts
          title="About"
          rows={[
            ['Status', statusLabel(game.status)],
            ['Critics', game.meta?.rating != null && `${game.meta.rating} of 100`],
            ['Starts with', START_LABELS[startOf(game)]],
            ['On Linux', report && report.tier !== 'unknown' && PROTON_TIERS[report.tier].label],
            ['Size', game.sizeBytes > 0 && fmtBytes(game.sizeBytes)],
            ['Added', fmtDate(game.addedAt)],
          ]}
        />
      </div>
      {game.review?.trim() && (
        <section className="orbit-tv-notes">
          <h2 className="orbit-title-2">Your review</h2>
          <p>{game.review.trim()}</p>
        </section>
      )}
      {game.notes.trim() && (
        <section className="orbit-tv-notes">
          <h2 className="orbit-title-2">Notes</h2>
          <p>{game.notes.trim()}</p>
        </section>
      )}
    </div>
  );
}
