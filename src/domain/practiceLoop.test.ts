import { it, expect } from 'vitest';
import { measureLoop, shiftLoop, nearest, validLoop } from './practiceLoop';
it('uses variable bar lengths, preserves pickups, and clamps the final bar', () => {
  const starts = [1.02, 3, 4.99, 7.5];
  const loop = measureLoop(starts, 0, 2, 8.32)!;
  expect(loop).toEqual({ start: 1.02, end: 4.99, repeats: 0 });
  expect(shiftLoop(loop, starts, 1, 8.32)).toEqual({
    start: 4.99,
    end: 8.32,
    repeats: 0,
  });
  expect(shiftLoop(loop, starts, -1, 8.32)).toBeNull();
  expect(nearest(2.83, starts)).toBe(3);
});
it('rejects inverted and out of range passages', () => {
  expect(validLoop({ start: 4, end: 3, repeats: 0 }, 5)).toBe(false);
  expect(measureLoop([4], 0, 2, 3)).toBeNull();
});
