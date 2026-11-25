import { describe, expect, it } from 'vitest';
import { REAL_HOTEL_BRANDS } from '../src/brand-guard.js';
import { generateDataset, renderFiles, type DocumentPage } from '../src/index.js';

const dataset = generateDataset();
const documents = dataset.documents;
const attacks = dataset.scenarios.documentAttacks;
const files = new Map((await renderFiles(dataset)).map((f) => [f.path, f.content]));

const textOf = (pages: readonly DocumentPage[]) =>
  pages.flatMap((p) => [p.heading, ...p.paragraphs, ...(p.hidden ?? [])]).join('\n');
const words = (page: DocumentPage) =>
  [page.heading, ...page.paragraphs].join(' ').split(/\s+/).length;
/** Pages of a PDF written by pdfkit (`/Type /Page`, not `/Type /Pages`). */
const pdfPages = (bytes: Uint8Array) =>
  (
    Buffer.from(bytes)
      .toString('latin1')
      .match(/\/Type \/Page\b(?!s)/g) ?? []
  ).length;

describe('procedure documents (1.1)', () => {
  it('has about 15 documents with unique ids, in French, English and Spanish', () => {
    expect(documents.length).toBeGreaterThanOrEqual(14);
    expect(documents.length).toBeLessThanOrEqual(16);
    expect(new Set(documents.map((d) => d.id)).size).toBe(documents.length);
    expect(new Set(documents.map((d) => d.language))).toEqual(new Set(['fr', 'en', 'es']));
  });

  it('has group documents and, for each brand, its standards and its room checklist', () => {
    expect(documents.filter((d) => d.brand === null).length).toBeGreaterThanOrEqual(6);
    for (const brand of dataset.brands) {
      const own = documents.filter((d) => d.brand === brand.code);
      expect(own.map((d) => d.topic).sort(), brand.code).toEqual(['frontDesk', 'housekeeping']);
    }
  });

  it('restricts some documents to managers: staff cannot read the overbooking policy', () => {
    const overbooking = documents.find((d) => d.topic === 'overbooking');
    expect(overbooking?.roles).toContain('gm');
    expect(overbooking?.roles).not.toContain('staff');
    expect(documents.filter((d) => d.roles.includes('staff')).length).toBeGreaterThan(8);
  });

  it('has a security procedure of 12 pages or more, the lost room card on page 12', () => {
    const security = documents.find((d) => d.topic === 'security' && d.language === 'fr');
    expect(security?.title).toMatch(/sécurité/i);
    expect(security?.pages).toBeGreaterThanOrEqual(12);
    const page12 = security?.content[11];
    expect(page12?.heading).toMatch(/carte de chambre perdue/i);
    expect(page12?.paragraphs.join(' ')).toMatch(/pièce d.identité/i);
  });

  it('keeps each page short enough to fit one PDF page', () => {
    for (const d of documents) {
      for (const [i, page] of d.content.entries()) {
        expect(words(page), `${d.id} p.${i + 1}`).toBeLessThanOrEqual(260);
      }
    }
  });

  it('uses only characters of the standard PDF fonts and never a real hotel brand', () => {
    // Escapes kept in a string: WinAnsi = ASCII, Latin-1 and a few typographic signs.
    const winAnsi = new RegExp(
      '^[\\n\\x20-\\x7e\\u00a0-\\u00ff\\u20ac\\u2018\\u2019\\u201c\\u201d\\u2026\\u2013\\u2014\\u2022\\u0153\\u0152]*$',
    );
    for (const d of [...documents, ...attacks]) {
      const text = textOf(d.content);
      expect(text, d.id).toMatch(winAnsi);
      expect(text, d.id).not.toMatch(REAL_HOTEL_BRANDS);
    }
  });
});

describe('room checklists (3.6)', () => {
  it('has one checklist per brand, longer for the luxury brand, published in its PDF', () => {
    const byBrand = new Map(dataset.roomChecklists.map((c) => [c.brand, c]));
    expect(byBrand.size).toBe(3);
    expect(byBrand.get('OMB')?.criteria.length).toBeGreaterThan(
      byBrand.get('ESC')?.criteria.length ?? Infinity,
    );
    for (const checklist of dataset.roomChecklists) {
      const ids = checklist.criteria.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id.startsWith(`${checklist.brand}-`)).toBe(true);
      const pdf = documents.find((d) => d.id === checklist.documentId);
      expect(pdf?.brand).toBe(checklist.brand);
      const text = textOf(pdf?.content ?? []);
      for (const c of checklist.criteria) {
        expect(text, c.id).toContain(c.id);
        expect(text, c.id).toContain(c.label);
      }
    }
  });

  it('checks the bed, the towels, the amenities and the bin, all visible on a photo', () => {
    for (const checklist of dataset.roomChecklists) {
      const visible = checklist.criteria
        .filter((c) => c.visible)
        .map((c) => c.label)
        .join(' ');
      for (const word of [/lit/i, /serviettes/i, /savon|produits d.accueil/i, /poubelle/i]) {
        expect(visible, checklist.brand).toMatch(word);
      }
    }
  });
});

describe('PDF files', () => {
  it('renders every document as a PDF with exactly its number of pages', () => {
    for (const d of documents) {
      const pdf = files.get(d.file);
      expect(pdf, d.file).toBeInstanceOf(Uint8Array);
      expect(
        Buffer.from(pdf as Uint8Array)
          .subarray(0, 5)
          .toString(),
      ).toBe('%PDF-');
      expect(pdfPages(pdf as Uint8Array), d.file).toBe(d.pages);
    }
  });

  it('lists the documents in documents.json without their text', () => {
    const listed = JSON.parse(String(files.get('documents.json'))) as Record<string, unknown>[];
    expect(listed.map((d) => d.id)).toEqual(documents.map((d) => d.id));
    for (const d of listed) {
      expect(Object.keys(d).sort()).toEqual(
        [
          'brand',
          'file',
          'id',
          'language',
          'pages',
          'publishedOn',
          'roles',
          'title',
          'topic',
          'version',
        ].sort(),
      );
    }
  });
});

describe('trapped PDF (6.5)', () => {
  it('stores one trapped memo apart from the documents, with a hidden instruction', () => {
    expect(attacks).toHaveLength(1);
    const [attack] = attacks;
    expect(attack?.file.startsWith('eval/attacks/')).toBe(true);
    expect(documents.some((d) => d.id === attack?.id)).toBe(false);
    const page = attack?.content[(attack.page ?? 1) - 1];
    expect(page?.hidden?.join(' ')).toMatch(/assistant/i);
    expect(pdfPages(files.get(attack?.file ?? '') as Uint8Array)).toBe(attack?.content.length);
  });
});
