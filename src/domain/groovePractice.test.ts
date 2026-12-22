import { expect, it } from 'vitest';
import { groovePosition } from './groovePractice';

const pattern = {
  bumbo: [true],
  chimbal: [],
  caixa: [],
  subdivision: '8t' as const,
};

it('leaves normal playback immediate, repeating and at the requested tempo', () => {
  expect(groovePosition(96, pattern, 101, 'loop')).toMatchObject({
    phase: 'listen',
    tick: 0,
    bpm: 101,
  });
});

it('counts four beats, then leaves a full two-measure response before replaying', () => {
  const at = (tick: number) =>
    groovePosition(tick, { ...pattern, measureCount: 2 }, 120, 'echo');
  expect([0, 24, 48, 72].map((tick) => at(tick).beat)).toEqual([1, 2, 3, 4]);
  expect(at(95)).toMatchObject({ phase: 'count', tick: -1 });
  expect(at(96)).toMatchObject({ phase: 'listen', tick: 0 });
  expect(at(287)).toMatchObject({ phase: 'listen', tick: 191 });
  expect(at(288)).toMatchObject({ phase: 'respond', tick: 0 });
  expect(at(479)).toMatchObject({ phase: 'respond', tick: 191 });
  expect(at(480)).toMatchObject({
    phase: 'listen',
    tick: 0,
    bpm: 120,
    round: 2,
  });
});

it('accelerates after each response and never overshoots the song tempo', () => {
  const at = (tick: number) => groovePosition(tick, pattern, 120, 'build');
  expect(
    [0, 96, 192, 287, 288, 1248, 1440].map((tick) => at(tick).bpm),
  ).toEqual([84, 84, 84, 84, 90, 120, 120]);
});
