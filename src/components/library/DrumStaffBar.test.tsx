import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DrumStaffBar, {
  drumStaffBeatWidth,
  drumStaffLead,
} from '@/components/library/DrumStaffBar';
import { fixtureDrumChart } from '@/domain/drumChartFixture';
import { drumNotation } from '@/domain/drumNotation';

const [bar] = drumNotation(
  fixtureDrumChart(1, [
    { bar: 0, beat: 0, midi: 49 },
    { bar: 0, beat: 0, midi: 42 },
    { bar: 0, beat: 0.5, midi: 46 },
    { bar: 0, beat: 1, midi: 38, dynamic: 'ghost' },
  ]),
);
const draw = (clef: boolean, meter: boolean) =>
  renderToStaticMarkup(
    <DrumStaffBar notation={bar} beatWidth={40} clef={clef} meter={meter} />,
  );
const count = (markup: string, attribute: string) =>
  markup.split(`${attribute}=`).length - 1;

describe('staff bar of the drum PDF', () => {
  it('draws the clef and the meter only when asked, in their own room', () => {
    const plain = draw(false, false);
    const signed = draw(true, true);
    const width = (markup: string) => Number(/width="(\d+)"/.exec(markup)?.[1]);

    expect(count(plain, 'data-clef')).toBe(0);
    expect(count(plain, 'data-meter')).toBe(0);
    expect(count(signed, 'data-clef')).toBe(2);
    expect(count(signed, 'data-meter')).toBe(2);
    expect(width(signed) - width(plain)).toBe(
      drumStaffLead({ clef: true, meter: true }),
    );
  });

  it('draws the ledger line, the open mark, and the ghost brackets', () => {
    const markup = draw(false, false);

    expect(count(markup, 'data-ledger')).toBe(1);
    expect(count(markup, 'data-open')).toBe(1);
    expect(count(markup, 'data-ghost')).toBe(2);
  });

  it('asks for more room when notes are closer', () => {
    const [dense] = drumNotation(
      fixtureDrumChart(1, [
        { bar: 0, beat: 0, midi: 38 },
        { bar: 0, beat: 0.25, midi: 38 },
      ]),
    );

    expect(drumStaffBeatWidth(dense)).toBeGreaterThan(30);
  });
});
