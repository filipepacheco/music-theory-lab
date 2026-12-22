export interface PracticeLoop {
  start: number;
  end: number;
  /** Zero repeats indefinitely. */
  repeats: number;
  alternate?: boolean;
  accelerate?: boolean;
}

export const MIN_LOOP = 0.2;

export function validLoop(loop: PracticeLoop, duration: number) {
  return (
    loop &&
    Number.isFinite(loop.start) &&
    Number.isFinite(loop.end) &&
    loop.start >= 0 &&
    loop.end <= duration &&
    loop.end - loop.start >= MIN_LOOP - 1e-8 &&
    (loop.alternate === undefined || typeof loop.alternate === 'boolean') &&
    (loop.accelerate === undefined || typeof loop.accelerate === 'boolean') &&
    Number.isSafeInteger(loop.repeats) &&
    loop.repeats >= 0
  );
}

export function measureAt(starts: number[], seconds: number) {
  const next = starts.findIndex((t) => t > seconds);
  return next < 0 ? starts.length - 1 : next - 1;
}

export function measureLoop(
  starts: number[],
  index: number,
  count: number,
  duration: number,
  repeats = 0,
): PracticeLoop | null {
  const start = starts[index];
  const end = Math.min(duration, starts[index + count] ?? duration);
  const loop = { start, end, repeats };
  return validLoop(loop, duration) ? loop : null;
}

export function shiftToBar(
  loop: PracticeLoop,
  starts: number[],
  index: number,
  duration: number,
) {
  const count =
    measureAt(starts, loop.end - 0.0001) - measureAt(starts, loop.start) + 1;
  const next = measureLoop(starts, index, count, duration, loop.repeats);
  return next && { ...loop, ...next };
}

export function shiftLoop(
  loop: PracticeLoop,
  starts: number[],
  direction: number,
  duration: number,
) {
  const index = starts.indexOf(loop.start);
  if (index >= 0 && (starts.includes(loop.end) || loop.end === duration)) {
    const count = measureAt(starts, loop.end - 0.0001) - index + 1;
    return shiftToBar(loop, starts, index + direction * count, duration);
  }
  const offset = (loop.end - loop.start) * direction;
  const next = { ...loop, start: loop.start + offset, end: loop.end + offset };
  return validLoop(next, duration) ? next : null;
}

export function nearest(seconds: number, points: number[]) {
  return points.reduce(
    (best, t) => (Math.abs(t - seconds) < Math.abs(best - seconds) ? t : best),
    points[0] ?? seconds,
  );
}
