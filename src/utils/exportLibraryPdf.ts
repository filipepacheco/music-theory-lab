import jsPDF from 'jspdf';
import { renderToStaticMarkup } from 'react-dom/server';
import { svg2pdf } from 'svg2pdf.js';
import type { ReactNode } from 'react';
import type { PdfFormat } from './exportStructurePdf';

interface ScoreItem {
  label: string;
  drawing?: ReactNode;
}
interface ScoreSection {
  name: string;
  rowLabels?: ReactNode;
  items: ScoreItem[];
}
interface LibraryPdfOptions {
  title: string;
  subtitle: string;
  heading: string;
  sections: ScoreSection[];
  format: PdfFormat;
}

const PAGE_MARGIN = 10;
const BAR_GAP = 2;
const BAR_HEADER = 5;
const SVG_SCALE = 0.27;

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

function barLayout(item: ScoreItem, maxWidth: number) {
  const element = item.drawing ? printableMarkup(item.drawing) : null;
  const svg = element?.querySelector('svg') ?? null;
  // PDF text stroking paints over the fill. Draw the white halo separately.
  for (const text of svg?.querySelectorAll('text[paint-order="stroke"]') ??
    []) {
    const halo = text.cloneNode(true) as SVGTextElement;
    halo.setAttribute('fill', '#ffffff');
    halo.setAttribute('stroke', '#ffffff');
    text.before(halo);
    text.removeAttribute('stroke');
    text.removeAttribute('paint-order');
  }
  const svgWidth = Number(svg?.getAttribute('width')) || 1;
  const svgHeight = Number(svg?.getAttribute('height')) || 0;
  const scale = Math.min(SVG_SCALE, maxWidth / svgWidth);
  return {
    svg,
    label: item.label,
    chord: element?.querySelector('[data-chord-tag]')?.textContent?.trim(),
    scale,
    width: svg ? svgWidth * scale : Math.min(43, maxWidth),
    height: svgHeight * scale,
  };
}

export async function createLibraryPdf(options: LibraryPdfOptions) {
  const doc = new jsPDF({
    format: options.format === 'a4' ? 'a4' : [160, 228],
    unit: 'mm',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const width = pageWidth - PAGE_MARGIN * 2;
  let y = PAGE_MARGIN;
  doc.setProperties({ title: options.title, subject: options.heading });

  function text(
    value: string,
    x: number,
    baseline: number,
    size: number,
    bold = false,
  ) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor('#202020');
    doc.text(value, x, baseline);
  }

  function header() {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    const title: string[] = doc.splitTextToSize(options.title, width);
    for (const line of title) {
      text(line, PAGE_MARGIN, y + 5, 15, true);
      y += 6;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (const line of doc.splitTextToSize(
      options.subtitle,
      width,
    ) as string[]) {
      text(line, PAGE_MARGIN, y + 3, 9);
      y += 4;
    }
    text(options.heading, PAGE_MARGIN, y + 4, 10, true);
    y += 9;
  }

  header();
  for (const section of options.sections) {
    const labels = section.rowLabels
      ? printableMarkup(section.rowLabels)
      : null;
    const labelWidth = labels ? 15 : 0;
    const available = width - labelWidth;
    const bars = section.items.map((item) => barLayout(item, available));
    let i = 0;
    while (i < bars.length) {
      const first = i === 0;
      const row = [bars[i++]];
      let rowWidth = row[0].width;
      while (
        i < bars.length &&
        rowWidth + BAR_GAP + bars[i].width <= available + 0.01
      ) {
        rowWidth += BAR_GAP + bars[i].width;
        row.push(bars[i++]);
      }
      const height = BAR_HEADER + Math.max(...row.map((bar) => bar.height));
      let newPage = false;
      if (y + height + (first ? 7 : 0) > pageHeight - PAGE_MARGIN - 4) {
        doc.addPage();
        y = PAGE_MARGIN;
        header();
        newPage = true;
      }
      if (first || newPage) {
        text(section.name, PAGE_MARGIN, y + 4, 10, true);
        y += 7;
      }
      if (labels) {
        const scale = row.find(({ svg }) => svg)?.scale ?? SVG_SCALE;
        let labelY = parseFloat(labels.style.paddingTop) || 0;
        if (row.some(({ svg }) => svg)) {
          for (const label of labels.querySelectorAll<HTMLElement>(
            '[role=listitem]',
          )) {
            const labelHeight = parseFloat(label.style.height) || 0;
            text(
              label.textContent ?? '',
              PAGE_MARGIN,
              y + BAR_HEADER + (labelY + labelHeight / 2) * scale + 1,
              7,
            );
            labelY += labelHeight;
          }
        }
      }
      let x = PAGE_MARGIN + labelWidth;
      for (const bar of row) {
        doc.setDrawColor('#b4b4b4');
        doc.setLineWidth(0.15);
        doc.rect(x, y, bar.width, height);
        text(bar.label, x + 1, y + 3.4, 8);
        if (bar.chord) {
          doc.setFontSize(8);
          const chord = bar.chord.replace(/♭/g, 'b').replace(/♯/g, '#');
          const chordX = x + bar.width - doc.getTextWidth(chord) - 1;
          text(chord, Math.max(x + 8, chordX), y + 3.4, 8);
        }
        if (bar.svg) {
          await svg2pdf(bar.svg, doc, {
            x,
            y: y + BAR_HEADER,
            width: bar.width,
            height: bar.height,
          });
        }
        x += bar.width + BAR_GAP;
      }
      y += height + BAR_GAP;
    }
    y += 2;
  }

  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    text(String(page), pageWidth - PAGE_MARGIN - 4, pageHeight - 6, 8);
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
