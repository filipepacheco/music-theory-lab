import { describe, expect, it } from 'vitest';
import { recordingUnplayable } from '@/components/library/recordingUnplayable';
import type { RocksmithAudioState } from '@/hooks/useRocksmithAudio';

const ready = (playable: boolean): RocksmithAudioState => ({
  status: 'ready',
  url: 'blob:recording',
  fileName: 'gravacao.ogg',
  origin: 'psarc',
  playable,
});

describe('recordingUnplayable', () => {
  it('keeps a linked recording the browser opens', () => {
    expect(recordingUnplayable(ready(true), { failed: false })).toBe(false);
  });

  it('gives up on a recording the browser failed to open', () => {
    expect(recordingUnplayable(ready(true), { failed: true })).toBe(true);
  });

  it('gives up on a format the browser says it cannot play', () => {
    expect(recordingUnplayable(ready(false), {})).toBe(true);
  });

  it('does not judge a recording that is missing or still loading', () => {
    expect(recordingUnplayable({ status: 'missing' }, { failed: true })).toBe(
      false,
    );
    expect(recordingUnplayable({ status: 'loading' }, { failed: true })).toBe(
      false,
    );
  });
});
