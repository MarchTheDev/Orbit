import { useCallback, useEffect, useState } from 'react';
import { cacheSize, dataDir, dataDirSize, dataPortable, isNative } from '../services/native';

export interface DataFolder {
  path: string;
  /** Everything in the folder, in bytes. */
  size: number;
  cache: number;
  /** True when this copy keeps its files beside the program. */
  portable: boolean;
}

/** The folder Orbit keeps its own files in, and what it takes. */
export function useDataFolder(): { folder: DataFolder | null; measuring: boolean; measure: () => Promise<void> } {
  const [folder, setFolder] = useState<DataFolder | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const measure = useCallback(async () => {
    if (!isNative()) return;
    setMeasuring(true);
    try {
      const [path, size, cache, portable] = await Promise.all([dataDir(), dataDirSize(), cacheSize(), dataPortable().catch(() => false)]);
      if (path) setFolder({ path, size, cache, portable });
    } finally {
      setMeasuring(false);
    }
  }, []);
  useEffect(() => {
    void measure();
  }, [measure]);
  return { folder, measuring, measure };
}
