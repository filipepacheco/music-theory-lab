// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import RecordingChart from '@/components/library/RecordingChart';
import type { ChordSegment } from '@/components/library/libraryData';
import type { LibraryAudio } from '@/components/library/useLibraryAudio';

vi.mock('@/components/instruments/BassNeck', () => ({
  default: ({ highlight }: { highlight: { pitchClasses: number[] } }) => (
    <div>{highlight.pitchClasses.join(',')}</div>
  ),
}));

afterEach(cleanup);

function setup(ready = true) {
  const starts = [0, 1.8, 4, 6, 8];
  const segments: ChordSegment[] = starts.map((start_seconds, i) => ({
    start_seconds,
    end_seconds: starts[i + 1] ?? 10,
    label: i === 0 ? 'unknown' : 'minor',
    root_pc: i === 0 ? null : 0,
    candidate_label: '',
    confidence: i === 0 ? null : 0.88,
  }));
  const bars = segments.map((raw, index) => ({
    index,
    startSeconds: raw.start_seconds,
    endSeconds: raw.end_seconds,
    chords: [{ raw, chord: index === 0 ? '?' : 'Cm', romanNumeral: null }],
  }));
  const practice = {
    loop: null,
    rate: 1,
    pass: 0,
    setLoop: vi.fn(),
    setRate: vi.fn(),
  };
  const audio: LibraryAudio = {
    practice,
    ready,
    playing: false,
    currentSeconds: 0,
    duration: 10,
    seek: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
  };
  render(
    <RecordingChart
      audio={audio}
      starts={starts}
      groups={[]}
      bars={bars}
      segments={segments}
    />,
  );
  return { audio, practice };
}

const tap = (name: RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));

it('studies an estimated minor triad without a linked file and leaves uncertain bars blank', () => {
  const { audio } = setup(false);
  expect(screen.queryByText('Terça menor')).toBeNull();
  tap(/Compasso 2,/);
  expect(screen.getByText('0,3,7')).toBeTruthy();
  expect(screen.getByText('Eb')).toBeTruthy();
  expect(screen.getByText(/88%/)).toBeTruthy();
  expect(audio.seek).not.toHaveBeenCalled();
});

it('selects four measures in reverse order and starts on the earlier downbeat', () => {
  const { audio, practice } = setup();
  tap(/Repetir compassos/);
  tap(/Compasso 5,/);
  expect(audio.seek).not.toHaveBeenCalled();
  tap(/Compasso 2,/);
  expect(practice.setLoop).toHaveBeenCalledWith({
    start: 1.8,
    end: 10,
    repeats: 0,
  });
  expect(audio.seek).toHaveBeenCalledWith(1.8);
  expect(audio.play).toHaveBeenCalledOnce();
});

it('cancels the pending range and seeks without triggering playback', () => {
  const { audio, practice } = setup();
  tap(/Repetir compassos/);
  tap(/Compasso 2,/);
  tap(/Cancelar seleção/);
  tap(/Compasso 3,/);
  expect(audio.seek).toHaveBeenCalledWith(4);
  expect(practice.setLoop).not.toHaveBeenCalled();
  expect(audio.play).not.toHaveBeenCalled();
});

it('auditions a measure when tap playback is enabled', () => {
  const { audio } = setup();
  tap(/Tocar ao selecionar/);
  tap(/Compasso 3,/);
  expect(audio.seek).toHaveBeenCalledWith(4);
  expect(audio.play).toHaveBeenCalledOnce();
});
