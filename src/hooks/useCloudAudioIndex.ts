import { useSyncExternalStore } from 'react';
import {
  chartAudioSync,
  type CloudAudioIndex,
} from '@/services/chartAudioSync';

export function useCloudAudioIndex(): CloudAudioIndex {
  return useSyncExternalStore(chartAudioSync.subscribe, chartAudioSync.index);
}
