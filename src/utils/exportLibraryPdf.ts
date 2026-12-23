import jsPDF from 'jspdf';
import { renderToStaticMarkup } from 'react-dom/server';
import { svg2pdf } from 'svg2pdf.js';
import type { ReactNode } from 'react';
import {
  layoutScore,
  type PlacedBox,
  type ScoreBox,
} from '@/domain/scorePageLayout';
import type { PdfFormat } from './exportStructurePdf';

/** Units on each side of a repeated bar for its repeat barline. */
const REPEAT_PAD = 8;

export interface PdfBar {
  /** Units a beat needs so that its symbols do not touch. */
  minBeatWidth: number;
  /** Units before the first beat, for a clef or a meter. */
  leadUnits?: number;
  draw: (beatWidth: number) => ReactNode;
}
interface ScoreRest {
  label: string;
  draw?: undefined;
}
interface ScoreBar extends PdfBar {
  /** The bar stands for a run of equal bars, between repeat barlines. */
  repeated?: boolean;
  label: string;
  beats: number;
}
interface LibraryPdfOptions {
  title: string;
  subtitle: string;
  subject: string;
  /** Units over each drawing for the bar number. */
  barHeader: number;
  /** Units of a bar drawing that are not beats. */
  barPad: number;
  sections: { name: string; items: (ScoreRest | ScoreBar)[] }[];
  format: PdfFormat;
}

const PAGE_MARGIN = 8;
const LABEL_FONT_SIZE = 5.5;
/** Units from the top of a bar to the symbols of its first row. */
const LABEL_ROOM = 13;
const MM_PER_POINT = 25.4 / 72;

const PRINT_COLORS: Record<string, string> = {
  'bg-card': '#ffffff',
  'bg-base': '#ffffff',
  'live-tint': '#ffffff',
  'border-default': '#b4b4b4',
  'border-strong': '#787878',
  'text-muted': '#505050',
};

function printableMarkup(node: ReactNode): HTMLElement {
  const markup = renderToStaticMarkup(node).replace(
    /var\(--color-([\w-]+)\)/g,
    (_, color: string) => PRINT_COLORS[color] ?? '#202020',
  );
  const template = document.createElement('template');
  template.innerHTML = markup;
  return template.content.firstElementChild as HTMLElement;
}

const GLYPH_WIDTH = 0.56;

/**
 * svg2pdf has no `paint-order`, centres `dominant-baseline` too high, and
 * falls back to Times for a font weight that Helvetica does not have.
 */
function preparePdfText(svg: SVGSVGElement) {
  svg.setAttribute('font-family', 'helvetica');
  for (const node of svg.querySelectorAll('[font-weight]')) {
    const bold = Number(node.getAttribute('font-weight')) >= 600;
    node.setAttribute('font-weight', bold ? 'bold' : 'normal');
  }
  const texts = [...svg.querySelectorAll('text')];
  const firstMark = [...svg.children].find((child) =>
    child.contains(texts[0] ?? null),
  );
  for (const text of texts) {
    const size = Number(text.getAttribute('font-size'));
    const x = Number(text.getAttribute('x'));
    const y = Number(text.getAttribute('y'));
    const value = text.textContent ?? '';
    const lowercase = /^[xo]$/.test(value);
    if (text.getAttribute('paint-order') === 'stroke') {
      // A white box hides the row line. All boxes go under all symbols.
      const width = value.length * size * GLYPH_WIDTH + 1;
      const height = size * (lowercase ? 0.6 : 0.8);
      const centred = text.getAttribute('text-anchor') === 'middle';
      const box = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'rect',
      );
      box.setAttribute('x', String(centred ? x - width / 2 : x - 0.5));
      box.setAttribute('y', String(y - height / 2));
      box.setAttribute('width', String(width));
      box.setAttribute('height', String(height));
      box.setAttribute('fill', '#ffffff');
      svg.insertBefore(box, firstMark ?? null);
      text.removeAttribute('stroke');
      text.removeAttribute('paint-order');
    }
    text.removeAttribute('dominant-baseline');
    text.setAttribute('y', String(y + size * (lowercase ? 0.26 : 0.36)));
  }
}

function barDrawing(node: ReactNode) {
  const element = printableMarkup(node);
  const svg = element.querySelector('svg') as SVGSVGElement;
  preparePdfText(svg);
  return {
    svg,
    chord: element
      .querySelector('[data-chord-tag]')
      ?.textContent?.trim()
      .replace(/♭/g, 'b')
      .replace(/♯/g, '#'),
    width: Number(svg.getAttribute('width')),
    height: Number(svg.getAttribute('height')),
  };
}

/** Two bars with the same value look the same in the PDF. */
export function printedBar(node: ReactNode): string {
  const { svg, chord } = barDrawing(node);
  // The spoken label names the bar number.
  svg.removeAttribute('aria-label');
  return `${chord ?? ''}|${svg.outerHTML}`;
}

/** The heights of the staff or string lines, from the top. */
function staffLines(svg: SVGSVGElement): number[] {
  return [...svg.querySelectorAll('line')]
    .filter(
      (line) =>
        line.getAttribute('x1') === '0' &&
        line.getAttribute('x2') === svg.getAttribute('width'),
    )
    .map((line) => Number(line.getAttribute('y1')))
    .sort((a, b) => a - b);
}

export async function createLibraryPdf(options: LibraryPdfOptions) {
  const doc = new jsPDF({
    format: options.format === 'a4' ? 'a4' : [160, 228],
    unit: 'mm',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const width = pageWidth - PAGE_MARGIN * 2;
  doc.setProperties({ title: options.title, subject: options.subject });

  function font(size: number, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor('#202020');
  }

  /** Writes one line, in a smaller size when it is wider than `room`. */
  function fitText(
    value: string,
    x: number,
    baseline: number,
    size: number,
    room: number,
    bold = false,
  ) {
    font(size, bold);
    const natural = doc.getTextWidth(value);
    if (natural > room) doc.setFontSize((size * room) / natural);
    doc.text(value, x, baseline);
    return Math.min(natural, room);
  }

  function drawRepeatBarlines(box: PlacedBox, lines: number[]) {
    const unit = box.scale;
    const y = (units: number) => box.y + (options.barHeader + units) * unit;
    const top = lines[0];
    const bottom = lines[lines.length - 1];
    const left = { edge: box.x, inward: unit };
    const right = { edge: box.x + box.width, inward: -unit };
    for (const { edge, inward } of [left, right]) {
      doc.setDrawColor('#787878');
      doc.setLineWidth(0.5 * unit);
      for (const line of lines) {
        doc.line(edge, y(line), edge + REPEAT_PAD * inward, y(line));
      }
      doc.setDrawColor('#202020');
      doc.setFillColor('#202020');
      doc.setLineWidth(2 * unit);
      doc.line(edge + inward, y(top), edge + inward, y(bottom));
      doc.setLineWidth(0.8 * unit);
      doc.line(edge + 3.4 * inward, y(top), edge + 3.4 * inward, y(bottom));
      for (const offset of [-3, 3]) {
        const dot = y((top + bottom) / 2 + offset);
        doc.circle(edge + 6 * inward, dot, 1.2 * unit, 'F');
      }
    }
  }

  const sections = options.sections.map(({ items }) =>
    items.map(
      (item): ScoreBox =>
        item.draw
          ? {
              kind: 'bar',
              beats: item.beats,
              minBeatWidth: item.minBeatWidth,
              leadUnits:
                (item.leadUnits ?? 0) + (item.repeated ? 2 * REPEAT_PAD : 0),
              heightUnits:
                options.barHeader +
                barDrawing(item.draw(item.minBeatWidth)).height,
            }
          : { kind: 'rest' },
    ),
  );
  const layout = layoutScore(
    sections,
    {
      width: pageWidth,
      height: pageHeight,
      margin: PAGE_MARGIN,
      headerHeight: 11,
    },
    options.barPad,
  );

  for (let page = 0; page < layout.pageCount; page += 1) {
    if (page > 0) doc.addPage();
    fitText(options.title, PAGE_MARGIN, PAGE_MARGIN + 4, 13, width, true);
    fitText(options.subtitle, PAGE_MARGIN, PAGE_MARGIN + 8, 7.5, width - 12);
    if (layout.pageCount > 1) {
      font(7.5);
      doc.text(
        `${page + 1}/${layout.pageCount}`,
        pageWidth - PAGE_MARGIN,
        PAGE_MARGIN + 8,
        { align: 'right' },
      );
    }
  }

  for (const heading of layout.headings) {
    doc.setPage(heading.page + 1);
    const { name } = options.sections[heading.section];
    fitText(name, heading.x, heading.y + 3, 8.5, width / 2 - 5, true);
  }

  for (const box of layout.boxes) {
    doc.setPage(box.page + 1);
    const item = options.sections[box.section].items[box.item];
    doc.setDrawColor('#b4b4b4');
    doc.setLineWidth(0.15);
    doc.rect(box.x, box.y, box.width, box.height);
    if (!item.draw) {
      fitText(item.label, box.x + 0.8, box.y + 2.6, 6.5, box.width - 1.6);
      continue;
    }
    const drawing = barDrawing(item.draw(box.beatWidth));
    const pad = item.repeated ? REPEAT_PAD * box.scale : 0;
    await svg2pdf(drawing.svg, doc, {
      x: box.x + pad,
      y: box.y + options.barHeader * box.scale,
      width: drawing.width * box.scale,
      height: drawing.height * box.scale,
    });
    if (item.repeated) {
      drawRepeatBarlines(box, staffLines(drawing.svg));
    }
    // The number stays over the symbols of the top row.
    const size = Math.min(
      Math.max(LABEL_FONT_SIZE, (9 * box.scale) / MM_PER_POINT),
      (LABEL_ROOM * box.scale - 0.4) / 0.72 / MM_PER_POINT,
    );
    const baseline = box.y + size * MM_PER_POINT * 0.72 + 0.3;
    const room = box.width - 1.2;
    const used = fitText(
      item.label,
      box.x + 0.6,
      baseline,
      size,
      drawing.chord ? room * 0.6 : room,
      item.repeated,
    );
    if (drawing.chord) {
      font(size, true);
      const chordRoom = room - used - 0.8;
      const chordWidth = Math.min(doc.getTextWidth(drawing.chord), chordRoom);
      fitText(
        drawing.chord,
        box.x + box.width - 0.6 - chordWidth,
        baseline,
        size,
        chordRoom,
        true,
      );
    }
  }
  return doc;
}

export async function exportLibraryPdf(options: LibraryPdfOptions) {
  const doc = await createLibraryPdf(options);
  const filename =
    options.title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_') ||
    'biblioteca';
  doc.save(`${filename}.pdf`);
}
