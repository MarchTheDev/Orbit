import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { cloudTransferActive, currentCloudTransfer, isNative, watchCloudTransfer, type CloudPulse } from '../services/native';

/** The cloud copy that is running, and whether closing has to be asked about. */
export function useCloudTransfer() {
  const [closing, setClosing] = useState<'backup' | 'restore' | null>(null);
  const [job, setJob] = useState<CloudPulse | null>(null);

  // Do not listen with onCloseRequested. That makes every close wait for the
  // page, and finishing the close needs a permission this app does not have,
  // so the window then cannot be closed at all.
  useEffect(() => {
    if (!isNative()) return;
    const stops = [
      listen('cloud-transfer-close', () => setClosing(currentCloudTransfer() ?? 'backup')),
      listen<CloudPulse>('cloud-transfer', (event) => {
        if (cloudTransferActive()) setJob(event.payload);
      }),
    ];
    const stopWatch = watchCloudTransfer(setJob);
    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten()).catch(() => undefined);
      stopWatch();
    };
  }, []);

  return { job, closing, keepOpen: () => setClosing(null) };
}
