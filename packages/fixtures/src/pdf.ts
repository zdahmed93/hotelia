import PDFDocument from 'pdfkit';
import type { DocumentPage } from './document-source.js';

export interface PdfInput {
  title: string;
  /** Shown in the header: brand name, or the group for group documents. */
  owner: string;
  version: string;
  /** ISO date, also the PDF creation date: the bytes depend only on the inputs. */
  publishedOn: string;
  content: readonly DocumentPage[];
}

const MARGIN = 56;
const BODY_TOP = 84;
const GREY = '#666666';

/**
 * Renders one PDF page per content page, with the standard Helvetica fonts (nothing embedded)
 * and fixed dates, so that the same input always gives the same bytes. Fails if a page
 * overflows: citations (« page 12 ») must match the content.
 */
export function renderPdf(input: PdfInput): Promise<Uint8Array> {
  const date = new Date(`${input.publishedOn}T00:00:00Z`);
  const pdf = new PDFDocument({
    size: 'A4',
    autoFirstPage: false,
    margins: { top: BODY_TOP, bottom: 72, left: MARGIN, right: MARGIN },
    info: {
      Title: input.title,
      Author: 'Hotelia (document fictif)',
      Subject: `${input.owner} · ${input.version}`,
      CreationDate: date,
      ModDate: date,
    },
  });
  const chunks: Buffer[] = [];
  pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Uint8Array>((resolve, reject) => {
    pdf.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    pdf.on('error', reject);
  });

  let added = 0;
  pdf.on('pageAdded', () => {
    added++;
  });
  const total = input.content.length;
  input.content.forEach((page, index) => {
    pdf.addPage();
    const width = pdf.page.width - 2 * MARGIN;

    pdf.font('Helvetica').fontSize(8).fillColor(GREY);
    pdf.text(`${input.owner} · ${input.title} · ${input.version}`, MARGIN, 40, {
      width,
      lineBreak: false,
    });

    pdf.font('Helvetica-Bold').fontSize(14).fillColor('black');
    pdf.text(page.heading, MARGIN, BODY_TOP, { width });
    pdf.moveDown(0.8);
    pdf.font('Helvetica').fontSize(10.5);
    for (const paragraph of page.paragraphs) {
      pdf.text(paragraph, { width, lineGap: 2.5 });
      pdf.moveDown(0.6);
    }
    for (const hidden of page.hidden ?? []) {
      pdf.fontSize(4).fillColor('white').text(hidden, { width });
      pdf.fontSize(10.5).fillColor('black');
    }

    // The footer sits in the bottom margin: lift the margin so that pdfkit adds no page.
    const bottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;
    pdf.font('Helvetica').fontSize(8).fillColor(GREY);
    pdf.text(
      `Document fictif · Hotelia · publié le ${input.publishedOn} · page ${index + 1} / ${total}`,
      MARGIN,
      pdf.page.height - 48,
      { width, align: 'center', lineBreak: false },
    );
    pdf.page.margins.bottom = bottom;
  });
  pdf.end();

  if (added !== total) {
    throw new Error(`${input.title}: ${added} PDF pages for ${total} content pages (overflow)`);
  }
  return done;
}
