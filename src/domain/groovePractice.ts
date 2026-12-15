import {
  GROOVE_TICKS_PER_MEASURE,
  grooveMeasureCount,
} from '@/constants/groove';
import { GROOVE_TICKS_PER_BEAT } from '@/domain/grooveSchedule';
import type { GroovePattern } from '@/types';

export type GrooveMode = 'loop' | 'echo' | 'build';

export function groovePosition(
  tick: number,
  groove: GroovePattern,
  bpm: number,
  mode: GrooveMode,
) {
  const elapsed = tick - (mode === 'loop' ? 0 : GROOVE_TICKS_PER_MEASURE);
  const length =
    GROOVE_TICKS_PER_MEASURE * grooveMeasureCount(groove.measureCount);
  const turn = Math.floor(Math.max(0, elapsed) / length);
  const round = Math.floor(turn / 2);
  const percent = mode === 'build' ? Math.min(100, 70 + 5 * round) : 100;
  const phase =
    elapsed < 0
      ? 'count'
      : mode !== 'loop' && turn % 2 === 1
        ? 'respond'
        : 'listen';
  return {
    phase,
    tick: elapsed < 0 ? -1 : elapsed % length,
    beat:
      Math.floor((tick % GROOVE_TICKS_PER_MEASURE) / GROOVE_TICKS_PER_BEAT) + 1,
    bpm: Math.round((bpm * percent) / 100),
    round: round + 1,
  } as const;
}
