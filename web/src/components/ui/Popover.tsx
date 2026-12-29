import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../utils/cn';

/**
 * A button and the small panel it opens.
 *
 * Closes on Escape, on a press outside, and when the panel asks it to. Escape
 * is marked as used, so whatever is behind the panel does not close as well.
 */
export function Popover({
  label,
  button,
  children,
  className,
  buttonClassName = 'orbit-btn-plain',
  align = 'end',
  role = 'dialog',
}: {
  /** What a screen reader calls the button and its panel. */
  label: string;
  button: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
  buttonClassName?: string;
  align?: 'start' | 'end';
  role?: 'dialog' | 'menu';
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener('pointerdown', away);
    // Captured, so the panel answers before the page behind it does.
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);

  return (
    <div ref={box} className="orbit-popover">
      <button
        ref={trigger}
        type="button"
        className={buttonClassName}
        aria-haspopup={role}
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((current) => !current)}
      >
        {button}
      </button>
      {open && (
        <div role={role} aria-label={label} className={cn('orbit-popover-panel', className)} data-align={align}>
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

/** One of a few answers, side by side. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="orbit-field">
      <span>{label}</span>
      <div className="orbit-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
