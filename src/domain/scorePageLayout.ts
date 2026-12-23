/**
 * Places the bars of a song on two-column pages. Lengths are in mm, except
 * the ones named `units`, which are drawing units (`scale` mm each).
 */
export type ScoreBox =
  | {
      kind: 'bar';
      beats: number;
      /** Units a beat needs so that its symbols do not touch. */
      minBeatWidth: number;
      heightUnits: number;
      /** Units before the first beat, for a clef or a meter. */
      leadUnits?: number;
    }
  | { kind: 'rest' };

export interface ScorePage {
  width: number;
  height: number;
  margin: number;
  /** Height the title takes at the top of each page. */
  headerHeight: number;
}

export interface PlacedBox {
  section: number;
  item: number;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Units, or 0 for a rest. */
  beatWidth: number;
  scale: number;
}

export interface PlacedHeading {
  section: number;
  page: number;
  x: number;
  y: number;
}

export interface ScoreLayout {
  scale: number;
  pageCount: number;
  boxes: PlacedBox[];
  headings: PlacedHeading[];
}

export const SCORE_COLUMNS = 2;
export const SCORE_MAX_SCALE = 0.27;
/** Below this the fret numbers and the drum symbols are too small to read. */
export const SCORE_MIN_SCALE = 0.12;
export const SCORE_HEADING_HEIGHT = 4;
const SCALE_STEP = 0.0025;
const COLUMN_GAP = 5;
const LINE_GAP = 1;
const SECTION_GAP = 1.2;
const REST_HEIGHT = 4;
/** Four first: a line holds the usual phrase of four bars, */
const BARS_PER_LINE = [4, 8, 2, 1];
/** unless another length prints this much larger. */
const LARGER_BY = 1.15;
/** A dense fill may break its line, but most lines keep the same length. */
const MAX_SPLIT_LINES = 0.05;
const BALANCE_STEP = 1;
const EPSILON = 1e-6;

interface LineBox {
  item: number;
  width: number;
  beatWidth: number;
  scale: number;
}

/**
 * The boxes of one line, or null when they do not fit. The bars share the
 * line evenly by beat; a dense bar takes the extra room it needs from others.
 */
function fitLine(
  boxes: readonly ScoreBox[],
  from: number,
  to: number,
  slots: number,
  usualBeats: number,
  widthUnits: number,
  barPadUnits: number,
): Omit<LineBox, 'scale'>[] | null {
  const line = boxes.slice(from, to).map((box) => ({
    beats: box.kind === 'bar' ? box.beats : usualBeats,
    min: box.kind === 'bar' ? box.minBeatWidth : 0,
    rest: box.kind === 'rest',
    lead: box.kind === 'bar' ? (box.leadUnits ?? 0) : 0,
  }));
  const beats = line.reduce((sum, box) => sum + box.beats, 0);
  // A short last line keeps the bar width of a full one.
  let freeBeats = Math.max(beats, slots * usualBeats);
  const lead = line.reduce((sum, box) => sum + box.lead, 0);
  let freeRoom = widthUnits - slots * barPadUnits - lead;
  const fixed = new Set<number>();
  for (;;) {
    const share = freeRoom / freeBeats;
    const dense = line.findIndex(
      (box, i) => !fixed.has(i) && box.min > share + EPSILON,
    );
    if (dense < 0) {
      return line.map((box, i) => {
        const beatWidth = fixed.has(i) ? box.min : share;
        return {
          item: from + i,
          width: barPadUnits + box.lead + box.beats * beatWidth,
          beatWidth: box.rest ? 0 : beatWidth,
        };
      });
    }
    fixed.add(dense);
    freeRoom -= line[dense].beats * line[dense].min;
    freeBeats -= line[dense].beats;
    if (freeRoom < -EPSILON) return null;
    if (fixed.size === line.length) freeBeats = Math.max(freeBeats, 1);
  }
}

function sectionLines(
  boxes: readonly ScoreBox[],
  barsPerLine: number,
  usualBeats: number,
  columnWidth: number,
  scale: number,
  barPadUnits: number,
): LineBox[][] {
  const widthUnits = columnWidth / scale;
  const lines: LineBox[][] = [];
  const place = (from: number, to: number, slots: number) => {
    const line = fitLine(
      boxes,
      from,
      to,
      slots,
      usualBeats,
      widthUnits,
      barPadUnits,
    );
    if (line) {
      lines.push(line.map((box) => ({ ...box, scale })));
    } else if (slots > 1) {
      const half = Math.ceil(slots / 2);
      place(from, Math.min(to, from + half), half);
      if (from + half < to) place(from + half, to, half);
    } else {
      // One bar wider than the column: shrink that bar alone.
      const box = boxes[from] as Extract<ScoreBox, { kind: 'bar' }>;
      const width =
        barPadUnits + (box.leadUnits ?? 0) + box.beats * box.minBeatWidth;
      lines.push([
        {
          item: from,
          width,
          beatWidth: box.minBeatWidth,
          scale: columnWidth / width,
        },
      ]);
    }
  };
  for (let i = 0; i < boxes.length; i += barsPerLine) {
    place(i, Math.min(boxes.length, i + barsPerLine), barsPerLine);
  }
  return lines;
}

function usualBeatCount(sections: readonly (readonly ScoreBox[])[]): number {
  const counts = new Map<number, number>();
  for (const box of sections.flat()) {
    if (box.kind === 'bar') {
      counts.set(box.beats, (counts.get(box.beats) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 4;
}

function placeScore(
  sections: readonly (readonly ScoreBox[])[],
  page: ScorePage,
  barPadUnits: number,
  usualBeats: number,
  barsPerLine: number,
  scale: number,
  bottom: number = page.height - page.margin,
): ScoreLayout & { splitLines: number } {
  const columnWidth =
    (page.width - page.margin * 2 - COLUMN_GAP * (SCORE_COLUMNS - 1)) /
    SCORE_COLUMNS;
  const top = page.margin + page.headerHeight;
  const boxes: PlacedBox[] = [];
  const headings: PlacedHeading[] = [];
  let column = 0;
  let lineCount = 0;
  let fullLineCount = 0;
  let y = top;
  sections.forEach((items, section) => {
    if (y > top) y += SECTION_GAP;
    const lines = sectionLines(
      items,
      barsPerLine,
      usualBeats,
      columnWidth,
      scale,
      barPadUnits,
    );
    lineCount += lines.length;
    fullLineCount += Math.ceil(items.length / barsPerLine);
    lines.forEach((line, index) => {
      const height = Math.max(
        REST_HEIGHT,
        ...line.map((placed) => {
          const box = items[placed.item];
          return box.kind === 'bar' ? box.heightUnits * placed.scale : 0;
        }),
      );
      const heading = index === 0 ? SCORE_HEADING_HEIGHT : 0;
      if (y > top && y + heading + height > bottom + EPSILON) {
        column += 1;
        y = top;
      }
      const at = {
        page: Math.floor(column / SCORE_COLUMNS),
        x: page.margin + (column % SCORE_COLUMNS) * (columnWidth + COLUMN_GAP),
      };
      if (heading) {
        headings.push({ section, ...at, y });
        y += heading;
      }
      let x = at.x;
      for (const placed of line) {
        const width = placed.width * placed.scale;
        boxes.push({ ...placed, section, page: at.page, x, y, width, height });
        x += width;
      }
      y += height + LINE_GAP;
    });
  });
  return {
    scale,
    pageCount: Math.floor(column / SCORE_COLUMNS) + 1,
    boxes,
    headings,
    splitLines: (lineCount - fullLineCount) / Math.max(1, fullLineCount),
  };
}

/** The fewest pages first, then the largest drawing that keeps that count. */
export function layoutScore(
  sections: readonly (readonly ScoreBox[])[],
  page: ScorePage,
  barPadUnits: number,
): ScoreLayout {
  const usualBeats = usualBeatCount(sections);
  const place = (barsPerLine: number, scale: number, bottom?: number) =>
    placeScore(
      sections,
      page,
      barPadUnits,
      usualBeats,
      barsPerLine,
      scale,
      bottom,
    );
  const steps = Math.round((SCORE_MAX_SCALE - SCORE_MIN_SCALE) / SCALE_STEP);
  let best: { layout: ScoreLayout; barsPerLine: number } | null = null;
  for (const barsPerLine of BARS_PER_LINE) {
    for (let step = 0; step <= steps; step += 1) {
      const layout = place(barsPerLine, SCORE_MAX_SCALE - step * SCALE_STEP);
      if (layout.splitLines > MAX_SPLIT_LINES) continue;
      if (
        best === null ||
        layout.pageCount < best.layout.pageCount ||
        (layout.pageCount === best.layout.pageCount &&
          layout.scale >
            best.layout.scale *
              (barsPerLine === best.barsPerLine ? 1 + EPSILON : LARGER_BY))
      ) {
        best = { layout, barsPerLine };
      }
      if (layout.pageCount === 1) break;
    }
  }
  // One bar on a line never splits, so there is always a layout.
  const { layout, barsPerLine } = best!;
  if (layout.pageCount > 1) return layout;
  // Raise the bottom of a single page until its columns are even.
  let balanced = layout;
  let bottom = page.height - page.margin;
  while (bottom > page.margin + page.headerHeight) {
    bottom -= BALANCE_STEP;
    const shorter = place(barsPerLine, layout.scale, bottom);
    if (shorter.pageCount > 1) break;
    balanced = shorter;
  }
  return balanced;
}
