import { describe, expect, it } from 'vitest';
import { fixtureDrumChart, type HitSpec } from '@/domain/drumChartFixture';
import { drumNotation } from '@/domain/drumNotation';

const KICK = 36;
const SNARE = 38;
const HAT = 42;
const OPEN_HAT = 46;

const hits = (midi: number, ...beats: number[]): HitSpec[] =>
  beats.map((beat) => ({ bar: 0, beat, midi }));
const notate = (specs: HitSpec[], bars = 1) =>
  drumNotation(fixtureDrumChart(bars, specs));

describe('drum notation', () => {
  it('beams straight eighths two beats at a time', () => {
    const [bar] = notate([
      ...hits(HAT, 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5),
      ...hits(KICK, 0, 2),
    ]);

    expect(bar.groups.map(({ start, end }) => [start, end])).toEqual([
      [0, 2],
      [2, 4],
    ]);
    expect(bar.groups[0].notes.map(({ beams }) => beams)).toEqual([1, 1, 1, 1]);
    expect(bar.groups[0].notes[0].pieces.map(({ place }) => place)).toEqual([
      'chimbal',
      'bumbo',
    ]);
    expect(bar.rests).toEqual([]);
  });

  it('writes sixteenths, triplets, and thirty-seconds in their own beats', () => {
    const [bar] = notate([
      ...hits(SNARE, 0, 0.25, 0.5, 0.75),
      ...hits(SNARE, 1, 1 + 16 / 48, 1 + 32 / 48),
      ...hits(SNARE, 2, 2.125, 2.25, 2.375, 2.5, 2.625, 2.75, 2.875),
      ...hits(SNARE, 3),
    ]);

    expect(bar.groups.map((group) => group.notes[0].beams)).toEqual([
      2, 1, 3, 0,
    ]);
    expect(bar.groups.map((group) => group.tuplet)).toEqual([
      undefined,
      3,
      undefined,
      undefined,
    ]);
  });

  it('puts a rest on an empty beat and before a late note', () => {
    const [bar] = notate(hits(SNARE, 0.5, 2.75));

    expect(bar.rests).toEqual(
      expect.arrayContaining([
        { beat: 0, value: 1, dotted: false },
        { beat: 2, value: 1, dotted: true },
        { beat: 3, value: 0, dotted: false },
      ]),
    );
  });

  it('fills an empty bar with one rest', () => {
    const [, bar] = notate(hits(KICK, 0), 2);

    expect(bar.groups).toEqual([]);
    expect(bar.rests).toEqual([{ beat: 0, value: 'bar', dotted: false }]);
  });

  it('writes a hit played near a beat on that beat, also across the bar', () => {
    const [first, second] = notate(
      [...hits(HAT, 0, 1), ...hits(KICK, 1 / 48, 47 / 48, 3 + 47 / 48)],
      2,
    );

    expect(
      first.groups.flatMap(({ notes }) =>
        notes.map((note) => [note.beat, note.pieces.length]),
      ),
    ).toEqual([
      [0, 2],
      [1, 2],
    ]);
    expect(second.groups[0].notes[0].beat).toBe(0);
  });

  it('keeps the crash, the ride, and both toms of one step apart', () => {
    const [bar] = notate([49, 51, 48, 45].flatMap((midi) => hits(midi, 0)));

    expect(bar.groups[0].notes[0].pieces.map(({ place }) => place)).toEqual([
      'crash',
      'ride',
      'tomAgudo',
      'tomMedio',
    ]);
  });

  it('marks an open hi-hat, a pedal, a rim hit, and the dynamics', () => {
    const [bar] = notate([
      { bar: 0, beat: 0, midi: OPEN_HAT, dynamic: 'accent' },
      { bar: 0, beat: 1, midi: 44 },
      { bar: 0, beat: 2, midi: 37, dynamic: 'ghost' },
    ]);
    const heads = bar.groups.flatMap(({ notes }) =>
      notes.flatMap(({ pieces }) => pieces),
    );

    expect(heads).toMatchObject([
      { place: 'chimbal', open: true, dynamic: 'accent' },
      { place: 'pedal', open: false },
      { place: 'caixa', variant: true, dynamic: 'ghost' },
    ]);
  });
});
