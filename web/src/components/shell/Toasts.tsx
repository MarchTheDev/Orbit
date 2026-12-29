import { useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { onToast, type ToastMessage } from '../../utils/toast';

interface Toast extends ToastMessage {
  id: number;
}

/** How long a note stays, or null for one that waits for an answer. */
export function toastStay(message: ToastMessage): number | null {
  if (message.brief) return 8000;
  if (message.actions?.length || message.sticky) return null;
  const letters = message.text.length + (message.detail?.length ?? 0);
  return Math.min(7000, Math.max(2600, 1800 + letters * 24));
}

/**
 * Short notes in the corner: what just happened, and whether it worked.
 *
 * They sit above any dialog, because a note that lands behind the dialog it
 * came from is never read.
 */
export function Toasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const close = (id: number) => setToasts((current) => current.filter((toast) => toast.id !== id));

  useEffect(() => onToast((message) => {
    const id = Date.now() + Math.random();
    // Only one Undo is offered at a time, and it is always for the last edit.
    setToasts((current) => [...(message.brief ? current.filter((toast) => !toast.brief) : current), { ...message, id }]);
    const stay = toastStay(message);
    if (stay !== null) window.setTimeout(() => close(id), stay);
  }), []);

  return (
    <div className="orbit-notices" aria-live="polite">
      {toasts.map((toast) => {
        const failed = toast.tone === 'error';
        const Icon = failed ? CircleAlert : CircleCheck;
        return (
          <div key={toast.id} className="orbit-notice" data-tone={toast.tone} role={failed ? 'alert' : undefined}>
            <Icon className="orbit-notice-icon size-4" strokeWidth={1.5} />
            <div className="min-w-0 flex-1">
              <p>{toast.text}</p>
              {toast.detail && <small>{toast.detail}</small>}
              {!!toast.actions?.length && (
                <div className="orbit-notice-actions">
                  {toast.actions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => {
                        action.onSelect();
                        close(toast.id);
                      }}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="orbit-notice-close" onClick={() => close(toast.id)} aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
