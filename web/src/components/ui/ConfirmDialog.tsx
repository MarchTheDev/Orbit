import { Modal } from './Modal';

/** A deliberate second step before something that cannot be taken back. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel = 'Continue',
  cancelLabel = 'Keep it',
  onConfirm,
  onCancel,
  pad = false,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /**
   * Let the overlay's controller reach the two answers. They are buttons
   * outside any box, so `data-overlay` is what tells the pad they are part of
   * the panel it is driving.
   */
  pad?: boolean;
}) {
  return (
    <Modal title={title} size="sm" onClose={onCancel}>
      <p className="leading-relaxed text-muted">{description}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" data-overlay={pad || undefined} className="orbit-btn-plain" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" data-overlay={pad || undefined} className="orbit-btn-solid is-danger" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
