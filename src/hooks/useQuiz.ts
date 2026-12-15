import { useReducer, useCallback, useEffect, useRef } from 'react';
import { useSynth } from '@/hooks/useSynth';
import { useAppStore } from '@/store/useAppStore';
import {
  createInitialQuizSessionState,
  quizSessionReducer,
} from '@/domain/quizSession';
import type { QuizSessionState } from '@/domain/quizSession';
import {
  getPreferredRootName,
  computeVoicingOctaveMap,
  ascendVoicing,
} from '@/utils/noteHelpers';
import {
  generateQuestion,
  type QuizMode,
  type QuizQuestion,
} from '@/utils/quizGenerator';

export type { QuizScore } from '@/domain/quizSession';
export type QuizState = QuizSessionState;

export function useQuiz() {
  const [session, dispatch] = useReducer(
    quizSessionReducer,
    undefined,
    createInitialQuizSessionState,
  );
  const {
    mode,
    question,
    selectedAnswer,
    isCorrect,
    score,
    showingResult,
    keyLimited,
  } = session;

  const { playNote, playChord } = useSynth();
  const rootNote = useAppStore((s) => s.rootNote);
  const isMinor = useAppStore((s) => s.isMinor);
  const selectChord = useAppStore((s) => s.selectChord);
  const setHighlightedNotes = useAppStore((s) => s.setHighlightedNotes);

  const timersRef = useRef<number[]>([]);
  const schedule = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  }, []);
  const cancelPending = useCallback(() => {
    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const playQuestion = useCallback(
    (q: QuizQuestion, notes = q.notes) => {
      cancelPending();
      if (q.referenceNotes) {
        playChord(q.referenceNotes, q.octave);
        schedule(() => playChord(notes, q.octave), 1200);
      } else if (q.sequential) {
        const [first, second] = ascendVoicing(notes, q.octave);
        playNote(first.note, first.octave);
        schedule(() => playNote(second.note, second.octave), 500);
      } else {
        playChord(notes, q.octave);
      }
    },
    [playNote, playChord, schedule, cancelPending],
  );

  const playFirstNote = useCallback(() => {
    if (!question?.sequential) return;
    cancelPending();
    playNote(question.notes[0], question.octave);
  }, [question, playNote, cancelPending]);

  const reveal = useCallback(
    (q: QuizQuestion, notes: number[]) => {
      if (q.type === 'degree') {
        const field = useAppStore.getState().harmonicField;
        selectChord(field.findIndex((chord) => chord.notes[0] === notes[0]));
      } else if (!q.sequential) {
        setHighlightedNotes(
          notes,
          'var(--color-accent)',
          getPreferredRootName(notes[0]),
          computeVoicingOctaveMap(notes, q.octave),
        );
      }
    },
    [selectChord, setHighlightedNotes],
  );

  const compare = useCallback(
    (option: string) => {
      const notes = question?.optionNotes?.[option];
      if (!showingResult || !question || !notes) return;
      reveal(question, notes);
      playQuestion(question, notes);
    },
    [showingResult, question, playQuestion, reveal],
  );

  const newQuestion = useCallback(() => {
    cancelPending();
    const q = generateQuestion(
      mode,
      { rootNote, isMinor },
      { limitToKey: keyLimited },
    );
    dispatch({ type: 'questionGenerated', question: q });
    selectChord(null);

    playQuestion(q);
  }, [
    mode,
    rootNote,
    isMinor,
    keyLimited,
    playQuestion,
    selectChord,
    cancelPending,
  ]);

  const replayQuestion = useCallback(() => {
    if (!question) return;
    if (showingResult) reveal(question, question.notes);
    playQuestion(question);
  }, [question, playQuestion, showingResult, reveal]);

  const answer = useCallback(
    (selected: string) => {
      if (!question || showingResult) return;
      dispatch({ type: 'answer', selectedAnswer: selected });

      // Instrument highlights are feedback. Keep the first listen blind.
      reveal(question, question.notes);
    },
    [question, showingResult, reveal],
  );

  const changeMode = useCallback(
    (newMode: QuizMode) => {
      cancelPending();
      dispatch({ type: 'changeMode', mode: newMode });
      selectChord(null);
    },
    [selectChord, cancelPending],
  );

  const key =
    mode === 'degree' || (mode === 'chordId' && keyLimited)
      ? rootNote + (isMinor ? 12 : 0)
      : null;
  const previousKey = useRef(key);
  useEffect(() => {
    if (
      previousKey.current !== key &&
      previousKey.current !== null &&
      key !== null
    )
      changeMode(mode);
    previousKey.current = key;
  }, [key, mode, changeMode]);

  const resetScore = useCallback(() => {
    dispatch({ type: 'resetScore' });
  }, []);

  const toggleKeyLimited = useCallback(() => {
    cancelPending();
    selectChord(null);
    dispatch({ type: 'toggleKeyLimited' });
  }, [cancelPending, selectChord]);

  return {
    mode,
    question,
    selectedAnswer,
    isCorrect,
    score,
    showingResult,
    keyLimited,
    newQuestion,
    replayQuestion,
    playFirstNote,
    compare,
    answer,
    changeMode,
    resetScore,
    toggleKeyLimited,
  };
}
