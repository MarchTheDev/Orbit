import { PROTON_TIERS } from '../data/protonTiers';
import type { Game, ProtonReport } from '../types';
import { storeAppId } from './steam';

const MONTH = 30 * 24 * 60 * 60 * 1000;

/** The report kept with a game, unless it was about another store page. */
export function reportOf(game: Game): ProtonReport | null {
  const report = game.meta?.proton;
  return report && report.appId === storeAppId(game) ? report : null;
}

export function reportIsStale(game: Game, now = Date.now()): boolean {
  const report = reportOf(game);
  return !report || !(now - Date.parse(report.at) < MONTH);
}

/** `Runs perfectly after small changes, from 321 reports. Lately Platinum.` */
export function reportLine(report: ProtonReport): string {
  const { means } = PROTON_TIERS[report.tier];
  if (report.tier === 'native' || report.total === 0) return means;
  const from = `${means}, from ${report.total.toLocaleString()} ${report.total === 1 ? 'report' : 'reports'}`;
  return report.lately ? `${from}. Lately ${PROTON_TIERS[report.lately].label}.` : from;
}
