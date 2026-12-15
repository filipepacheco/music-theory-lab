// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuiz } from '@/hooks/useQuiz';
import { useAppStore } from '@/store/useAppStore';
import { generateQuestion } from '@/utils/quizGenerator';
import { INTERVAL_NAMES } from '@/constants/quizData';

const synth = vi.hoisted(() => ({ playNote: vi.fn(), playChord: vi.fn() }));
vi.mock('@/hooks/useSynth', () => ({ useSynth: () => synth }));

describe('ear training', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    useAppStore.setState(useAppStore.getInitialState());
  });

  it('keeps the instrument blind and plays the tonic on the first listen', () => {
    const { result } = renderHook(useQuiz);
    act(() => result.current.changeMode('degree'));
    act(() => result.current.newQuestion());
    const q = result.current.question!;
    expect(synth.playChord).toHaveBeenCalledExactlyOnceWith(
      q.referenceNotes,
      3,
    );
    act(() => vi.advanceTimersByTime(1200));
    expect(synth.playChord).toHaveBeenLastCalledWith(q.notes, 3);
    expect(useAppStore.getState().highlightedNotes).toEqual([]);
    act(() => result.current.answer(q.correctAnswer));
    expect(useAppStore.getState().selectedChordIndex).toBe(q.tipKey);
    act(() => result.current.replayQuestion());
    act(() =>
      useAppStore.setState({ isMinor: !useAppStore.getState().isMinor }),
    );
    act(() => vi.advanceTimersByTime(1200));
    expect(result.current.question).toBeNull();
    expect(synth.playChord).toHaveBeenCalledTimes(3);
  });

  it('leaves space for singing, then compares the chosen interval without rescoring', () => {
    const { result } = renderHook(useQuiz);
    act(() => result.current.newQuestion());
    const q = result.current.question!;
    act(() => result.current.playFirstNote());
    act(() => vi.advanceTimersByTime(500));
    expect(synth.playNote).toHaveBeenCalledTimes(2);
    expect(synth.playNote).toHaveBeenLastCalledWith(q.notes[0], 4);
    const wrong = q.options.find((option) => option !== q.correctAnswer)!;
    act(() => result.current.answer(wrong));
    act(() => result.current.compare(wrong));
    act(() => vi.advanceTimersByTime(500));
    const pitch =
      q.notes[0] + INTERVAL_NAMES.find((i) => i.label === wrong)!.semitones;
    expect(synth.playNote).toHaveBeenLastCalledWith(
      pitch % 12,
      4 + Math.floor(pitch / 12),
    );
    expect(result.current.score).toMatchObject({ total: 1, correct: 0 });
  });

  it.each(['interval', 'degree', 'chordType', 'chordId'] as const)(
    'has a distinct playable example for each %s choice',
    (mode) => {
      for (let rootNote = 0; rootNote < 12; rootNote++) {
        for (const isMinor of [true, false]) {
          for (const limitToKey of [true, false]) {
            const q = generateQuestion(
              mode,
              { rootNote, isMinor },
              { limitToKey },
            );
            const examples = q.options.map((label) =>
              q.optionNotes![label].join(','),
            );
            expect(new Set(examples).size).toBe(4);
            expect(q.optionNotes![q.correctAnswer]).toEqual(q.notes);
          }
        }
      }
    },
  );
});
