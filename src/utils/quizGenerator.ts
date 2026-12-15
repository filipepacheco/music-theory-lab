import { CHORD_TYPES } from '@/constants/chords';
import { getPreferredRootName } from '@/utils/noteHelpers';
import { getHarmonicField } from '@/utils/musicTheory';
import {
  INTERVAL_NAMES,
  ROMAN_NUMERALS_MAJOR,
  ROMAN_NUMERALS_MINOR,
} from '@/constants/quizData';

export type QuizMode = 'interval' | 'chordType' | 'degree' | 'chordId';

export interface QuizQuestion {
  type: QuizMode;
  notes: number[];
  octave: number;
  sequential: boolean;
  correctAnswer: string;
  options: string[];
  tipKey: string | number;
  referenceNotes?: number[];
  optionNotes?: Record<string, number[]>;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickDistractors(
  correct: string,
  all: string[],
  count: number,
): string[] {
  const others = all.filter((a) => a !== correct);
  return shuffle(others).slice(0, count);
}

export function generateIntervalQuestion(): QuizQuestion {
  const rootNote = randomInt(0, 11);
  const semitones = randomInt(1, 12);
  const secondNote = (rootNote + semitones) % 12;

  const correct = INTERVAL_NAMES.find((i) => i.semitones === semitones)!;
  const allLabels = INTERVAL_NAMES.filter((i) => i.semitones > 0).map(
    (i) => i.label,
  );
  const distractors = pickDistractors(correct.label, allLabels, 3);
  const options = shuffle([correct.label, ...distractors]);

  return {
    type: 'interval',
    optionNotes: Object.fromEntries(
      INTERVAL_NAMES.filter((i) => i.semitones > 0).map((i) => [
        i.label,
        [rootNote, (rootNote + i.semitones) % 12],
      ]),
    ),
    notes: [rootNote, secondNote],
    octave: 4,
    sequential: true,
    correctAnswer: correct.label,
    options,
    tipKey: semitones,
  };
}

export function generateChordTypeQuestion(): QuizQuestion {
  const rootNote = randomInt(0, 11);
  const quizTypes = ['major', 'minor', 'dim', 'aug', 'maj7', 'min7', 'dom7'];
  const chosenId = quizTypes[randomInt(0, quizTypes.length - 1)];
  const chord = CHORD_TYPES[chosenId];

  const notes = chord.intervals.map((i) => (rootNote + i) % 12);
  const allLabels = quizTypes.map((id) => CHORD_TYPES[id].label);
  const distractors = pickDistractors(chord.label, allLabels, 3);
  const options = shuffle([chord.label, ...distractors]);

  return {
    type: 'chordType',
    optionNotes: Object.fromEntries(
      quizTypes.map((id) => [
        CHORD_TYPES[id].label,
        CHORD_TYPES[id].intervals.map((i) => (rootNote + i) % 12),
      ]),
    ),
    notes,
    octave: 3,
    sequential: false,
    correctAnswer: chord.label,
    options,
    tipKey: chosenId,
  };
}

export function generateDegreeQuestion(
  rootNote: number,
  isMinor: boolean,
): QuizQuestion {
  const field = getHarmonicField(rootNote, isMinor);
  const numerals = isMinor ? ROMAN_NUMERALS_MINOR : ROMAN_NUMERALS_MAJOR;
  const degree = randomInt(0, 6);
  const correct = numerals[degree];
  const distractors = pickDistractors(correct, [...numerals], 3);
  const options = shuffle([correct, ...distractors]);

  const chord = field[degree];
  const tonic = field[0];

  return {
    type: 'degree',
    optionNotes: Object.fromEntries(
      field.map((c, i) => [numerals[i], c.notes]),
    ),
    notes: chord.notes,
    referenceNotes: tonic.notes,
    octave: 3,
    sequential: false,
    correctAnswer: correct,
    options,
    tipKey: degree,
  };
}

export interface ChordIdKeyContext {
  rootNote: number;
  isMinor: boolean;
}

export function generateChordIdQuestion(
  keyContext?: ChordIdKeyContext,
): QuizQuestion {
  if (keyContext) {
    return generateDiatonicChordIdQuestion(keyContext);
  }

  const quizTypes = ['major', 'minor', 'dom7', 'maj7', 'min7', 'dim'];
  const rootNote = randomInt(0, 11);
  const chosenId = quizTypes[randomInt(0, quizTypes.length - 1)];
  const chord = CHORD_TYPES[chosenId];
  const notes = chord.intervals.map((i) => (rootNote + i) % 12);
  const rootName = getPreferredRootName(rootNote);
  const correctLabel = `${rootName}${chord.symbol || ''}`;

  const optionNotes: Record<string, number[]> = { [correctLabel]: notes };
  function addOption(root: number, type: string) {
    const chord = CHORD_TYPES[type];
    const label = getPreferredRootName(root) + chord.symbol;
    optionNotes[label] = chord.intervals.map((i) => (root + i) % 12);
  }

  const otherTypes = quizTypes.filter((id) => id !== chosenId);
  addOption(rootNote, otherTypes[randomInt(0, otherTypes.length - 1)]);
  // Compare both quality and root without guessing notes from the label.
  addOption((rootNote + 5) % 12, chosenId);
  addOption((rootNote + 7) % 12, quizTypes[randomInt(0, quizTypes.length - 1)]);
  const options = shuffle(Object.keys(optionNotes));

  return {
    type: 'chordId',
    optionNotes,
    notes,
    octave: 3,
    sequential: false,
    correctAnswer: correctLabel,
    options,
    tipKey: chosenId,
  };
}

function generateDiatonicChordIdQuestion(
  keyContext: ChordIdKeyContext,
): QuizQuestion {
  const field = getHarmonicField(keyContext.rootNote, keyContext.isMinor);
  const degreeIndex = randomInt(0, 6);
  const chord = field[degreeIndex];

  const correctLabel = chord.chordName;
  const allLabels = field.map((c) => c.chordName);
  const distractors = pickDistractors(correctLabel, allLabels, 3);
  const options = shuffle([correctLabel, ...distractors]);

  const chordTypeEntry = Object.entries(CHORD_TYPES).find(
    ([, ct]) => ct.symbol === chord.chordSymbol,
  );
  const tipKey = chordTypeEntry ? chordTypeEntry[0] : 'major';

  return {
    type: 'chordId',
    optionNotes: Object.fromEntries(field.map((c) => [c.chordName, c.notes])),
    notes: chord.notes,
    octave: 3,
    sequential: false,
    correctAnswer: correctLabel,
    options,
    tipKey,
  };
}

export function generateQuestion(
  mode: QuizMode,
  keyContext: ChordIdKeyContext,
  opts?: { limitToKey?: boolean },
): QuizQuestion {
  switch (mode) {
    case 'interval':
      return generateIntervalQuestion();
    case 'chordType':
      return generateChordTypeQuestion();
    case 'degree':
      return generateDegreeQuestion(keyContext.rootNote, keyContext.isMinor);
    case 'chordId':
      return generateChordIdQuestion(opts?.limitToKey ? keyContext : undefined);
  }
}
