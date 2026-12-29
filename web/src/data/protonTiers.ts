import type { ProtonTier } from '../types';

/** ProtonDB's words, best first, with what each one means. */
export const PROTON_TIERS: Record<ProtonTier, { label: string; means: string }> = {
  native: { label: 'Native', means: 'It has a Linux version of its own' },
  platinum: { label: 'Platinum', means: 'Runs perfectly as it is' },
  gold: { label: 'Gold', means: 'Runs perfectly after small changes' },
  silver: { label: 'Silver', means: 'Playable, with small problems' },
  bronze: { label: 'Bronze', means: 'Runs, but crashes or has serious problems' },
  borked: { label: 'Does not run', means: 'Players could not get it to run' },
  unknown: { label: 'Not known', means: 'Not enough reports yet' },
};
