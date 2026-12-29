import type { GalleryItem } from '../services/native';

const DAY = 86_400_000;

/** When a capture was taken, the nearer the plainer. */
export function takenAt({ at }: GalleryItem, now = new Date()): string {
  if (!at) return 'Date unknown';
  const taken = new Date(at * 1000);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = taken.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (taken.getTime() >= midnight) return `Today, ${time}`;
  if (taken.getTime() >= midnight - DAY) return `Yesterday, ${time}`;
  const year = taken.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return `${taken.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year })}, ${time}`;
}

export function fileSize({ bytes }: GalleryItem): string {
  if (!bytes) return '';
  if (bytes < 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
