import type { HarmonicChord } from '@/utils/musicTheory';

// Pick a moving voice (prefer a step into the root), not a full voicing.
export function approachRoot(from: HarmonicChord, to: HarmonicChord) {
  const target = to.notes[0];
  const candidates = from.notes
    .map((note, i) => ({
      note,
      name: from.noteNames[i],
      distance: ((target - note + 18) % 12) - 6,
    }))
    .filter(({ distance }) => distance !== 0);
  candidates.sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance));
  const start = candidates[0];
  if (!start) return null;
  return {
    start,
    target,
    targetName: to.noteNames[0],
    targetOctave: 3 + Math.floor((start.note + start.distance) / 12),
  };
}
