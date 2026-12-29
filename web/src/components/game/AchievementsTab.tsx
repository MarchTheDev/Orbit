import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trophy } from 'lucide-react';
import type { Achievement, Game } from '../../types';
import { fetchAchievements } from '../../services/native';
import { fmtDate } from '../../utils/format';
import { SearchField } from '../ui/SearchField';
import { cn } from '../../utils/cn';

/**
 * The game's achievements, read from its Steam Community page.
 *
 * Whether an achievement is unlocked is the player's own mark, and clicking it
 * is the whole interaction - unless the Steam client on this machine has the
 * game, in which case it already knows the list and the moment each one
 * happened, needs nothing to be asked, and overwrites the ticks in both
 * directions because it knows what has *not* been unlocked too. For a game with
 * no local record the list comes from the community page instead, which cannot
 * say who has what, so the ticks stay the player's own. Nothing is ever
 * reported back. The share of players who have each one comes from Steam and is
 * worth showing: it is what tells you an achievement is rare.
 */
export function AchievementsTab({
  game,
  onUpdate,
}: {
  game: Game;
  onUpdate: (patch: Partial<Game>) => void;
}) {
  const rows = game.achievements ?? [];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  /** `all`, `unlocked` or `locked`, so a long list can be narrowed. */
  const [show, setShow] = useState<'all' | 'unlocked' | 'locked'>('all');

  const unlocked = rows.filter((a) => a.unlocked).length;

  const read = async () => {
    setLoading(true);
    setError(null);
    try {
      const fresh = await fetchAchievements(game.id);
      // What the player ticked was carried over by Rust; the rest of the list is
      // replaced, because the share of players moves and names get edited.
      onUpdate({ achievements: fresh });
      if (fresh.length === 0) setError('That game has no achievements to read.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  // The list is worth reading once when the tab is first opened, so the page is
  // not an empty box with a button in it. `rows.length` is deliberately not a
  // dependency: a read that comes back empty must not be retried forever.
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (tried || rows.length > 0) return;
    setTried(true);
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tried, rows.length]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((a) => {
      if (show === 'unlocked' && !a.unlocked) return false;
      if (show === 'locked' && a.unlocked) return false;
      if (!q) return true;
      return a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q);
    });
  }, [rows, query, show]);

  const toggle = (id: string) => {
    const next: Achievement[] = rows.map((a) =>
      // Locking it again by hand drops the moment Steam gave it: that date
      // described a real unlock, not this tick.
      a.id === id ? { ...a, unlocked: !a.unlocked, unlockedAt: a.unlocked ? 0 : a.unlockedAt } : a,
    );
    onUpdate({ achievements: next });
  };

  /** Anything Steam itself said, as opposed to a tick done here. */
  const synced = rows.some((a) => (a.unlockedAt ?? 0) > 0);

  return (
    <div className="orbit-achievements">
      <div className="orbit-section-head">
        <h2>Achievements</h2>
        <button type="button" className="orbit-btn-plain" onClick={() => void read()} disabled={loading}>
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} strokeWidth={1.5} />
          {loading ? 'Reading' : 'Read again'}
        </button>
      </div>
      {error && <p className="orbit-error-line">{error}</p>}
      {rows.length === 0 ? (
        !loading && <p className="orbit-quiet">None found yet. Orbit reads them from the game's Steam page.</p>
      ) : (
        <>
          <p>{unlocked} of {rows.length} unlocked{synced && ', read from Steam'}</p>
          <div className="orbit-achievements-bar" aria-hidden><i style={{ width: `${(unlocked / rows.length) * 100}%` }} /></div>
          <div className="orbit-toolrow">
            <SearchField value={query} onChange={setQuery} placeholder="Find an achievement" />
            <div className="orbit-segmented" role="group" aria-label="Which to show">
              {([['all', 'All'], ['unlocked', 'Unlocked'], ['locked', 'Locked']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>
              ))}
            </div>
          </div>
          {visible.length === 0 && <p className="orbit-quiet">Nothing matches that.</p>}
          <ul>
            {visible.map((a) => (
              <li key={a.id}>
                <button type="button" aria-pressed={a.unlocked} title={a.unlocked ? 'Lock this again' : 'Mark as unlocked'} onClick={() => toggle(a.id)}>
                  {a.icon ? <img src={a.icon} alt="" loading="lazy" /> : <span className="orbit-achievements-icon"><Trophy className="size-4" strokeWidth={1.5} /></span>}
                  <span className="orbit-achievements-name">
                    <strong>{a.name}</strong>
                    {a.description && <small>{a.description}</small>}
                  </span>
                  {a.percent > 0 && <small>{a.percent}% have it</small>}
                  <small className="orbit-achievements-when">
                    {!a.unlocked ? 'Locked' : (a.unlockedAt ?? 0) > 0 ? fmtDate(new Date((a.unlockedAt ?? 0) * 1000).toISOString()) : 'Unlocked'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
