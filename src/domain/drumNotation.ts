import type { ChartBars } from '@/domain/bassChart';
import type { DrumDynamic, DrumHit } from '@/domain/drumChart';

/** One stem: a step with one or more hits. */
export interface NoteStem<T> {
  step: number;
  pieces: T[];
  /** Beams of the note: 1 for an eighth, 2 for a sixteenth, 0 for longer. */
  beams: number;
  dotted: boolean;
  /** The note fills its whole beat, so a tuplet beat is a plain quarter. */
  fullBeat: boolean;
}

export interface NotationBeat<T> {
  beat: number;
  stepsPerBeat: number;
  tuplet?: number;
  /** The pieces hit on each step of the beat. */
  hits: T[][];
}

/** The beats beamed together: one beat, or two beats of straight eighths. */
export interface BeamGroup<T> {
  firstBeat: number;
  stepsPerBeat: number;
  tuplet?: number;
  /** The pieces hit on each step of the group. */
  hits: T[][];
}

export function beamGroups<T>(beats: readonly NotationBeat<T>[]) {
  const isEighths = (beat: NotationBeat<T> | undefined) =>
    beat?.stepsPerBeat === 2 && beat.tuplet === undefined;
  const groups: BeamGroup<T>[] = [];
  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const next = beats[index + 1];
    const pair = isEighths(beat) && isEighths(next) && beat.beat % 2 === 0;
    groups.push({
      firstBeat: beat.beat,
      stepsPerBeat: beat.stepsPerBeat,
      tuplet: beat.tuplet,
      hits: pair ? [...beat.hits, ...next.hits] : beat.hits,
    });
    if (pair) index += 1;
  }
  return groups;
}

/** Steps of a beat, counted as straight notes: a triplet eighth is an eighth. */
function notatedSteps({ stepsPerBeat, tuplet }: BeamGroup<unknown>): number {
  return tuplet ? (stepsPerBeat * 2) / 3 : stepsPerBeat;
}

function noteValue(quarters: number): { beams: number; dotted: boolean } {
  const level = Math.floor(Math.log2(quarters));
  return {
    beams: quarters >= 1 ? 0 : -level,
    dotted: quarters / 2 ** level === 1.5,
  };
}

/**
 * The stems of one beam group. A note lasts to the next hit of its group;
 * the last note lasts to the end of its own beat, because a beat with no hit
 * gets its own rest. A tuplet note is drawn with the value it stands for: a
 * triplet eighth as an eighth, a sextuplet sixteenth as a sixteenth.
 */
export function groupStems<T>(group: BeamGroup<T>): NoteStem<T>[] {
  const { hits, stepsPerBeat } = group;
  const steps: number[] = [];
  for (let step = 0; step < hits.length; step += 1) {
    if (hits[step].length > 0) steps.push(step);
  }
  return steps.map((step, index) => {
    const beatEnd = (Math.floor(step / stepsPerBeat) + 1) * stepsPerBeat;
    const stop = steps[index + 1] ?? beatEnd;
    const fullBeat = step % stepsPerBeat === 0 && stop - step === stepsPerBeat;
    return {
      step,
      pieces: hits[step],
      ...noteValue(fullBeat ? 1 : (stop - step) / notatedSteps(group)),
      fullBeat,
    };
  });
}

/** From the highest place on the staff to the lowest. */
export const NOTATION_PLACES = [
  'crash',
  'chimbal',
  'ride',
  'outros',
  'tomAgudo',
  'tomMedio',
  'caixa',
  'surdo',
  'bumbo',
  'pedal',
] as const;
export type NotationPlace = (typeof NOTATION_PLACES)[number];

export interface NotationHead {
  place: NotationPlace;
  dynamic: DrumDynamic;
  /** An open hi-hat. */
  open: boolean;
  /** A snare hit on the rim, or the bell of the ride. */
  variant: boolean;
}

export interface NotationNote extends Omit<NoteStem<NotationHead>, 'step'> {
  /** Position in the bar, in beats. */
  beat: number;
}

export interface NotationRest {
  beat: number;
  /** 'bar' fills an empty bar; a number is the beams of the rest (0: quarter). */
  value: 'bar' | number;
  dotted: boolean;
}

export interface NotationGroup {
  notes: NotationNote[];
  tuplet?: number;
  /** The beats that the group covers. */
  start: number;
  end: number;
}

export interface DrumNotationBar {
  beatCount: number;
  groups: NotationGroup[];
  rests: NotationRest[];
}

const PLACE_OF: Record<DrumHit['piece'], NotationPlace> = {
  bumbo: 'bumbo',
  caixa: 'caixa',
  chimbal: 'chimbal',
  tomAgudo: 'tomAgudo',
  tomMedio: 'tomMedio',
  surdo: 'surdo',
  pratoAtaque: 'crash',
  pratoConducao: 'ride',
  outros: 'outros',
};
const DYNAMICS: readonly DrumDynamic[] = ['ghost', 'normal', 'accent'];

/** Steps in a beat that a beat can be written with, the plainest first. */
const GRIDS: readonly { steps: number; tuplet?: number }[] = [
  { steps: 2 },
  { steps: 3, tuplet: 3 },
  { steps: 4 },
  { steps: 6, tuplet: 6 },
  { steps: 8 },
  { steps: 12, tuplet: 12 },
  { steps: 16 },
];
/** How far, in beats, a played hit can be from its written place. */
const TOLERANCE = 0.045;

function headOf(hit: DrumHit): NotationHead {
  return {
    place:
      hit.piece === 'chimbal' && hit.articulation === 'pedal'
        ? 'pedal'
        : PLACE_OF[hit.piece],
    dynamic: hit.dynamic,
    open: hit.articulation === 'open',
    variant: hit.articulation === 'crossStick' || hit.articulation === 'bell',
  };
}

/** Two hits of a piece on one step are one note, with the stronger marks. */
function mergeHeads(hits: DrumHit[]): NotationHead[] {
  const heads = new Map<NotationPlace, NotationHead>();
  for (const head of hits.map(headOf)) {
    const before = heads.get(head.place);
    heads.set(
      head.place,
      before
        ? {
            place: head.place,
            dynamic:
              DYNAMICS.indexOf(head.dynamic) > DYNAMICS.indexOf(before.dynamic)
                ? head.dynamic
                : before.dynamic,
            open: before.open || head.open,
            variant: before.variant && head.variant,
          }
        : head,
    );
  }
  return NOTATION_PLACES.flatMap((place) => heads.get(place) ?? []);
}

interface OffsetHit {
  offset: number;
  hit: DrumHit;
}

function notationBeat(
  beat: number,
  hits: OffsetHit[],
): NotationBeat<NotationHead> {
  const grid =
    GRIDS.find(({ steps }) =>
      hits.every(({ offset }) => {
        const step = offset * steps;
        return Math.abs(step - Math.round(step)) / steps <= TOLERANCE;
      }),
    ) ?? GRIDS[GRIDS.length - 1];
  const cells: DrumHit[][] = Array.from({ length: grid.steps }, () => []);
  for (const { offset, hit } of hits) {
    cells[Math.min(grid.steps - 1, Math.round(offset * grid.steps))].push(hit);
  }
  return {
    beat,
    stepsPerBeat: grid.steps,
    tuplet: grid.tuplet,
    hits: cells.map(mergeHeads),
  };
}

function notationBar(
  beatCount: number,
  hitsByBeat: OffsetHit[][],
): DrumNotationBar {
  if (hitsByBeat.every((hits) => hits.length === 0)) {
    return {
      beatCount,
      groups: [],
      rests: [{ beat: 0, value: 'bar', dotted: false }],
    };
  }
  const beats = hitsByBeat.map((hits, beat) => notationBeat(beat, hits));
  const rests: NotationRest[] = beats
    .filter(({ hits }) => hits.every((heads) => heads.length === 0))
    .map(({ beat }) => ({ beat, value: 0, dotted: false }));
  const groups = beamGroups(beats).flatMap((group): NotationGroup[] => {
    const stems = groupStems(group);
    if (stems.length === 0) return [];
    const { firstBeat, stepsPerBeat } = group;
    // A group that starts after its beat needs a rest before its first note.
    const gap = stems[0].step % stepsPerBeat;
    if (gap > 0) {
      const { beams, dotted } = noteValue(gap / notatedSteps(group));
      rests.push({
        beat: firstBeat + Math.floor(stems[0].step / stepsPerBeat),
        value: beams,
        dotted,
      });
    }
    return [
      {
        notes: stems.map(({ step, ...stem }) => ({
          ...stem,
          beat: firstBeat + step / stepsPerBeat,
        })),
        tuplet:
          stems.length === 1 && stems[0].fullBeat ? undefined : group.tuplet,
        start: firstBeat,
        end: firstBeat + group.hits.length / stepsPerBeat,
      },
    ];
  });
  return { beatCount, groups, rests };
}

/** The standard notation of each bar of a drum chart. */
export function drumNotation(
  chart: Pick<ChartBars, 'bars'> & { hits: readonly DrumHit[] },
): DrumNotationBar[] {
  const beats: OffsetHit[][][] = chart.bars.map(({ beatCount }) =>
    Array.from({ length: beatCount }, () => []),
  );
  for (const hit of chart.hits) {
    let bar = hit.bar;
    let beat = Math.floor(hit.beatInBar);
    let offset = hit.beatInBar - beat;
    // A hit played just before a beat is written on it.
    if (offset >= 1 - TOLERANCE) {
      offset = 0;
      beat += 1;
      if (beat >= (beats[bar]?.length ?? 0) && beats[bar + 1]) {
        bar += 1;
        beat = 0;
      }
    }
    beats[bar]?.[Math.min(beat, beats[bar].length - 1)]?.push({ offset, hit });
  }
  return beats.map((hits, bar) => notationBar(chart.bars[bar].beatCount, hits));
}
