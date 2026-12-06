import type { RocksmithAudioState } from '@/hooks/useRocksmithAudio';

/**
 * A linked recording the browser cannot play: either it says up front that
 * it does not know the format, or the element failed to open the file.
 */
export function recordingUnplayable(
  state: RocksmithAudioState,
  recording: { failed?: boolean },
): boolean {
  return (
    state.status === 'ready' && (!state.playable || recording.failed === true)
  );
}
