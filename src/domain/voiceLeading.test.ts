import { expect, it } from 'vitest';
import { getHarmonicField } from '@/utils/musicTheory';
import { approachRoot } from './voiceLeading';

it('resolves B3 up to C4 instead of dropping a major seventh', () => {
  const field = getHarmonicField(0);
  expect(approachRoot(field[4], field[0])).toMatchObject({
    start: { note: 11, distance: 1 },
    target: 0,
    targetOctave: 4,
  });
});

it('plays the advertised signed distance to the root across keys and modes', () => {
  for (let key = 0; key < 12; key++) {
    for (const minor of [false, true]) {
      const field = getHarmonicField(key, minor);
      for (const chord of field) {
        const { start, target, targetOctave } = approachRoot(chord, field[0])!;
        expect(target).toBe(key);
        expect(targetOctave * 12 + target - (36 + start.note)).toBe(
          start.distance,
        );
        expect(start.distance).not.toBe(0);
      }
    }
  }
});
