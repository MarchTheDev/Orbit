import { useEffect } from 'react';
import type { Game } from '../types';
import { parseGameRelease, toIsoDayKey } from '../utils/releaseCalendar';
import { announce } from '../utils/toast';

const TOLD = 'orbit.releaseDayTold';

/** Say it once on the day a game on the list comes out. */
export function useReleaseDay(games: Game[], ready: boolean, onOpen: () => void) {
  const out = ready ? games.filter((game) => game.playSecs === 0 && parseGameRelease(game).daysUntil === 0) : [];
  const names = out.map((game) => game.title).join(', ');
  useEffect(() => {
    const today = toIsoDayKey(new Date());
    if (!names || localStorage.getItem(TOLD) === `${today} ${names}`) return;
    localStorage.setItem(TOLD, `${today} ${names}`);
    announce({
      text: `${names} ${out.length === 1 ? 'is' : 'are'} out today`,
      sticky: true,
      actions: [{ label: 'Show the Backlog', onSelect: onOpen }],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);
}
