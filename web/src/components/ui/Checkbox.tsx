import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

/**
 * A checkbox that looks like part of the app.
 *
 * The native control is kept, since it is what the keyboard, the screen reader
 * and `:focus-visible` all understand, but it is drawn over rather than shown: an
 * OS tick inside an Orbit panel looks like a browser control that lost its way.
 * The box itself lives in `CheckboxBox`, which every row shares.
 */
export function CheckboxBox({
  checked,
  onChange,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <span className="relative flex size-4 shrink-0 items-center justify-center">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        title={title}
        className="peer size-4 cursor-pointer appearance-none rounded-[4px] border border-line bg-panel transition checked:border-fg checked:bg-fg disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Check
        className="pointer-events-none absolute size-2.5 opacity-0 transition peer-checked:opacity-100"
        style={{ color: 'var(--c-bg)' }}
        strokeWidth={3}
        aria-hidden
      />
    </span>
  );
}

/** A checkbox on its own row, with room for an explanation underneath. */
export function Checkbox({
  checked,
  onChange,
  label,
  hint,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  /** A second line under the label, for explaining the consequence. */
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-3 rounded-lg p-2 -mx-2',
        disabled
          ? 'cursor-not-allowed opacity-60'
          : 'cursor-pointer hover:bg-fg/5',
        className,
      )}
    >
      <span className="mt-0.5 flex">
        <CheckboxBox checked={checked} onChange={onChange} disabled={disabled} />
      </span>
      <span className="min-w-0 flex-1 overflow-visible">
        <span className="block break-words">{label}</span>
        {/* Hints carry tokens like PROTON_ENABLE_WAYLAND=1 that have no space
            to wrap at: without break-words the token walks out of the card's
            side, and against a narrow column it is the card that ends up
            reading as broken. */}
        {hint && <span className="mt-0.5 block overflow-visible break-words text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}

/** A checkbox for a footer or a tight row. */
export function CheckboxInline({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-fg">
      <CheckboxBox checked={checked} onChange={onChange} disabled={disabled} />
      {label}
    </label>
  );
}
