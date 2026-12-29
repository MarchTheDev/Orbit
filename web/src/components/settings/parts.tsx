import type { ReactNode } from 'react';
import type { Settings } from '../../types';
import { cn } from '../../utils/cn';
import { Select } from '../ui/Select';
import { Switch } from '../ui/Switch';
import { anchorFor } from './sections';

/** Takes a patch, or a function of the settings as they are now. */
export type SetSettings = (patch: Partial<Settings> | ((current: Settings) => Partial<Settings>)) => void;

export interface SectionProps {
  settings: Settings;
  setSettings: SetSettings;
}

/** A named run of settings. */
export function Group({ title, note, find, children }: { title: string; note?: ReactNode; find?: boolean; children?: ReactNode }) {
  return (
    <section id={find ? anchorFor(title) : undefined} className="orbit-setgroup">
      <h2 className="orbit-title-2">{title}</h2>
      {note && <p className="orbit-setnote">{note}</p>}
      {children}
    </section>
  );
}

/** One setting: its name and what it does on the left, its control on the right. */
export function Row({
  label,
  hint,
  stacked,
  children,
}: {
  label: string;
  hint?: ReactNode;
  /** Puts a wide control under the name. */
  stacked?: boolean;
  children?: ReactNode;
}) {
  return (
    <div id={anchorFor(label)} className={cn('orbit-setrow', stacked && 'is-stacked')}>
      <div>
        <p>{label}</p>
        {hint && <small>{hint}</small>}
      </div>
      {children && <div className="orbit-setrow-control">{children}</div>}
    </div>
  );
}

export function SwitchRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Row label={label} hint={hint}>
      <Switch label={label} checked={checked} disabled={disabled} onChange={onChange} />
    </Row>
  );
}

/** A choice. The line under the name says what the current one does. */
export function SelectRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; hint: string }[];
  onChange: (value: T) => void;
}) {
  const current = options.find((option) => option.value === value) ?? options[0];
  return (
    <Row label={label} hint={current?.hint}>
      <Select value={value} options={options} onChange={onChange} className="orbit-setselect" menuClassName="orbit-setselect-menu" ariaLabel={label} />
    </Row>
  );
}

export function RangeRow({
  label,
  hint,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  disabled,
  onChange,
  children,
}: {
  label: string;
  hint?: ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  children?: ReactNode;
}) {
  return (
    <Row label={label} hint={hint}>
      {children}
      <input
        type="range"
        className="orbit-range orbit-setrange"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="orbit-setvalue">{value}{unit}</span>
    </Row>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="orbit-setproblem">{children}</p> : null;
}

export const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));
