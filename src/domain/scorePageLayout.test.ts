import { describe, expect, it } from 'vitest';
import {
  layoutScore,
  SCORE_MAX_SCALE,
  SCORE_MIN_SCALE,
  type ScoreBox,
} from '@/domain/scorePageLayout';

const A4 = { width: 210, height: 297, margin: 8, headerHeight: 11 };
const PAD = 14;

const bar = (over: Partial<Extract<ScoreBox, { kind: 'bar' }>> = {}) =>
  ({
    kind: 'bar',
    beats: 4,
    minBeatWidth: 20,
    heightUnits: 72,
    ...over,
  }) satisfies ScoreBox;
const bars = (count: number) => Array.from({ length: count }, () => bar());

function barsByLine(layout: ReturnType<typeof layoutScore>) {
  const lines = new Map<string, number>();
  for (const { page, section, x, y } of layout.boxes) {
    const column = x < A4.width / 2 ? 0 : 1;
    const key = `${page}/${column}/${section}/${y}`;
    lines.set(key, (lines.get(key) ?? 0) + 1);
  }
  return [...lines.values()];
}

describe('score page layout', () => {
  it('fits a song of 116 bars on one A4 page, four bars to a line', () => {
    const sections = [8, 8, 8, 16, 16, 16, 10, 20, 14].map(bars);
    const layout = layoutScore(sections, A4, PAD);

    expect(layout.pageCount).toBe(1);
    expect(layout.boxes).toHaveLength(116);
    expect(Math.max(...barsByLine(layout))).toBe(4);
    expect(layout.boxes.some(({ x }) => x > A4.width / 2)).toBe(true);
  });

  it('keeps every box inside the margins, with no overlap in a line', () => {
    const sections = [bars(30), [{ kind: 'rest' } as const, ...bars(41)]];
    const { boxes } = layoutScore(sections, A4, PAD);

    boxes.forEach((box, i) => {
      expect(box.x + box.width).toBeLessThanOrEqual(
        A4.width - A4.margin + 0.01,
      );
      expect(box.y + box.height).toBeLessThanOrEqual(
        A4.height - A4.margin + 0.01,
      );
      const next = boxes[i + 1];
      if (next && next.y === box.y && next.x > box.x) {
        expect(next.x).toBeGreaterThanOrEqual(box.x + box.width - 0.01);
      }
    });
  });

  it('adds pages rather than print below the smallest readable scale', () => {
    const layout = layoutScore([bars(600)], A4, PAD);

    expect(layout.pageCount).toBeGreaterThan(1);
    expect(layout.scale).toBeGreaterThanOrEqual(SCORE_MIN_SCALE - 1e-9);
    expect(layout.boxes).toHaveLength(600);
  });

  it('does not stretch a short song, and evens its columns', () => {
    const layout = layoutScore([bars(16)], A4, PAD);

    expect(layout.scale).toBeLessThanOrEqual(SCORE_MAX_SCALE);
    const left = layout.boxes.filter(({ x }) => x < A4.width / 2 - 1);
    expect(left).toHaveLength(8);
  });

  it('gives a dense bar the beat width it needs', () => {
    const section = [bar({ minBeatWidth: 70 }), ...bars(39)];
    const { boxes } = layoutScore([section, bars(60)], A4, PAD);

    expect(boxes[0].beatWidth).toBeGreaterThanOrEqual(70);
    expect(boxes[1].beatWidth).toBeGreaterThanOrEqual(20);
  });

  it('adds the room of a clef to its bar', () => {
    const { boxes } = layoutScore([[bar({ leadUnits: 20 }), bar()]], A4, PAD);

    expect((boxes[0].width - boxes[1].width) / boxes[0].scale).toBeCloseTo(20);
  });

  it('shrinks a bar that is wider than a column', () => {
    const { boxes } = layoutScore([[bar({ minBeatWidth: 900 })]], A4, PAD);

    expect(boxes[0].width).toBeLessThan(A4.width / 2);
  });

  it('keeps a section heading with its first line', () => {
    const layout = layoutScore([bars(4), bars(150), bars(9)], A4, PAD);

    for (const heading of layout.headings) {
      const first = layout.boxes.find((b) => b.section === heading.section);
      expect(first).toMatchObject({ page: heading.page, x: heading.x });
    }
  });
});
