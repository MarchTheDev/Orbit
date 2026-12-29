import type { ReactNode } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import type { HltbData } from '../../types';
import { cn } from '../../utils/cn';
import { HltbExtraEstimate } from '../game/HltbExtraEstimate';

/** `12h`, or `12h 30m` when the half hour matters. */
function fmtHours(hours: number): string {
  const minutes = Math.round(hours * 60);
  const whole = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!whole) return `${rest}m`;
  return rest ? `${whole}h ${rest}m` : `${whole}h`;
}

/**
 * One game, looked at before it goes on the list.
 *
 * Its picture and name stay at the top and the answer at the bottom, and
 * everything known about it scrolls between them.
 */
export function PlanFrame({ title, picture, upright, onPictureError, line, source, adding, alreadyAdded, extra, onAdd, onBack, onClose, children }: {
  title: string;
  picture: string | null;
  /** The picture is a cover rather than a wide one. */
  upright?: boolean;
  onPictureError?: () => void;
  /** Who made it and when, under the name. */
  line: (string | null | undefined)[];
  /** Where the facts come from. */
  source: string;
  adding: boolean;
  alreadyAdded: boolean;
  /** Another button beside the answer. */
  extra?: ReactNode;
  onAdd: () => void;
  onBack: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const facts = line.filter(Boolean).join(', ');
  return (
    <>
      <div className="orbit-plan-bar">
        <button type="button" className="orbit-btn-plain" onClick={onBack}>
          <ArrowLeft strokeWidth={1.5} /> Search
        </button>
        <button type="button" className="orbit-modal-x" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
      </div>
      <div className="orbit-plan-body">
        <header className={cn('orbit-plan-face', upright && 'is-upright')}>
          {picture && <img src={picture} alt="" onError={onPictureError} />}
          <div>
            <h2 className="orbit-title">{title}</h2>
            {facts && <p className="orbit-setnote">{facts}</p>}
          </div>
        </header>
        {children}
      </div>
      <footer className="orbit-modal-foot orbit-edit-footer">
        <span className="orbit-setnote mr-auto">{source}</span>
        {extra}
        <button type="button" className="orbit-btn-plain" onClick={onBack}>Not yet</button>
        <button type="button" className="orbit-play is-small" disabled={adding || alreadyAdded} onClick={onAdd}>
          {alreadyAdded ? 'Already in Orbit' : adding ? 'Adding' : 'Add to backlog'}
        </button>
      </footer>
    </>
  );
}

export function PlanSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="orbit-title-2">{title}</h3>
      {children}
    </section>
  );
}

/** How long a game takes, first on the page because a plan is decided by it. */
export function PlanLength({ hltb, loading }: { hltb: HltbData | null; loading: boolean }) {
  const times = [
    { label: 'Story', hours: hltb?.main ?? 0 },
    { label: 'Story and extras', hours: hltb?.mainExtra ?? 0 },
    { label: 'Everything', hours: hltb?.completionist ?? 0 },
  ].filter((time) => time.hours > 0);
  return (
    <PlanSection title="How long it takes">
      {times.length > 0 ? (
        <dl className="orbit-plan-times">
          {times.map((time) => (
            <div key={time.label}>
              <dd>{fmtHours(time.hours)}</dd>
              <dt>{time.label}</dt>
            </div>
          ))}
        </dl>
      ) : (
        <p className="orbit-setnote">{loading ? 'Looking up its length' : 'Nobody has written down how long this one takes.'}</p>
      )}
      <HltbExtraEstimate hours={hltb?.mainExtra ?? 0} className="mt-2" />
      {hltb?.source === 'estimate' && <p className="orbit-setnote">These times are estimates. The real ones need the desktop app.</p>}
    </PlanSection>
  );
}
