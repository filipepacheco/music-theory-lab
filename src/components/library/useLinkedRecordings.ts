import { useEffect, useMemo, useState } from 'react';
import { useCloudAudioIndex } from '@/hooks/useCloudAudioIndex';
import { rocksmithLibrary } from '@/services/rocksmithLibrary';

const NONE: ReadonlySet<string> = new Set();

export function useLinkedRecordings(listShown: boolean): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(NONE);
  const cloud = useCloudAudioIndex();

  useEffect(() => {
    if (!listShown) return;
    let cancelled = false;
    void (async () => {
      try {
        const found = await rocksmithLibrary.listAudioIds();
        if (!cancelled) setIds(new Set(found));
      } catch {
        if (!cancelled) setIds(NONE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listShown]);

  return useMemo(() => new Set([...ids, ...cloud.keys()]), [ids, cloud]);
}
