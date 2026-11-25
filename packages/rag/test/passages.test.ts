import { generateDataset, renderFiles } from '@hotelia/fixtures';
import type { ProcedureDocument } from '@hotelia/shared';
import { describe, expect, it } from 'vitest';
import {
  buildPassages,
  chunkPages,
  extractPages,
  MAX_PASSAGE_CHARS,
  stripRepeatedLines,
  type Passage,
} from '../src/index.js';

const dataset = generateDataset();
const files = new Map((await renderFiles(dataset)).map((f) => [f.path, f.content]));
const pdfOf = (d: ProcedureDocument) => files.get(d.file) as Uint8Array;
const documents: ProcedureDocument[] = dataset.documents.map(({ content: _, ...d }) => d);
const security = documents.find((d) => d.id === 'procedure-securite');
if (!security) throw new Error('security procedure missing');

const passagesByDoc = new Map<string, Passage[]>();
for (const d of documents) passagesByDoc.set(d.id, await buildPassages(d, pdfOf(d)));
const all = [...passagesByDoc.values()].flat();

describe('extractPages', () => {
  it('returns the text of each page, without the repeated header and footer', async () => {
    const pages = await extractPages(pdfOf(security));
    expect(pages).toHaveLength(security.pages);
    expect(pages.map((p) => p.page)).toEqual(pages.map((_, i) => i + 1));
    const page12 = pages[11]?.lines.join('\n') ?? '';
    expect(page12).toMatch(/^12\. Carte de chambre perdue/);
    expect(page12).not.toMatch(/Document fictif|v4\.2|page 12 \/ 14/);
  });
});

describe('stripRepeatedLines', () => {
  it('drops a line found on half of the pages or more, digits aside', () => {
    const pages = [
      ['Groupe · Doc · v1.0', 'Titre A', 'Texte a.', 'page 1 / 3'],
      ['Groupe · Doc · v1.0', 'Titre B', 'Texte b.', 'page 2 / 3'],
      ['Groupe · Doc · v1.0', 'Titre C', 'Texte c.', 'page 3 / 3'],
    ];
    expect(stripRepeatedLines(pages)).toEqual([
      ['Titre A', 'Texte a.'],
      ['Titre B', 'Texte b.'],
      ['Titre C', 'Texte c.'],
    ]);
  });

  it('keeps everything in a one-page document', () => {
    expect(stripRepeatedLines([['Titre', 'Texte.']])).toEqual([['Titre', 'Texte.']]);
  });
});

describe('chunkPages', () => {
  it('rejoins the lines wrapped by the layout', () => {
    const page12 = passagesByDoc.get('procedure-securite')?.filter((p) => p.page === 12) ?? [];
    const text = page12.map((p) => p.text).join(' ');
    expect(text).toContain('lui demande son nom et son numéro de chambre');
    expect(text).toContain('pièce d’identité');
  });

  it('cuts long pages into passages of at most MAX_PASSAGE_CHARS, at sentence boundaries', () => {
    const pages = [
      {
        page: 1,
        lines: [
          'Titre',
          ...Array.from(
            { length: 40 },
            (_, i) => `Phrase numéro ${i} assez longue pour remplir la page.`,
          ),
        ],
      },
    ];
    const passages = chunkPages(security, pages);
    expect(passages.length).toBeGreaterThan(1);
    for (const p of passages) {
      expect(p.text.length).toBeLessThanOrEqual(MAX_PASSAGE_CHARS);
      expect(p.text).toMatch(/\.$/);
    }
  });
});

describe('buildPassages', () => {
  it('covers every page of every document, and nothing else', () => {
    for (const d of documents) {
      const pages = new Set(passagesByDoc.get(d.id)?.map((p) => p.page));
      expect(pages.size, d.id).toBe(d.pages);
    }
    expect(all.some((p) => p.documentId.startsWith('note-de-service'))).toBe(false);
  });

  it('carries the metadata the search filters on, and the heading of its page', () => {
    for (const p of all) {
      const d = documents.find((x) => x.id === p.documentId);
      expect(p).toMatchObject({
        title: d?.title,
        brand: d?.brand,
        roles: d?.roles,
        language: d?.language,
        topic: d?.topic,
        version: d?.version,
      });
      expect(p.heading.length).toBeGreaterThan(0);
    }
    const page12 = all.find((p) => p.documentId === 'procedure-securite' && p.page === 12);
    expect(page12?.heading).toBe('12. Carte de chambre perdue');
  });

  it('gives each passage a stable, unique id', async () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    const again = await buildPassages(security, pdfOf(security));
    expect(again.map((p) => p.id)).toEqual(passagesByDoc.get(security.id)?.map((p) => p.id));
  });

  it('keeps every checklist criterion findable', () => {
    for (const checklist of dataset.roomChecklists) {
      const text = (passagesByDoc.get(checklist.documentId) ?? []).map((p) => p.text).join(' ');
      for (const c of checklist.criteria) expect(text, c.id).toContain(c.id);
    }
  });
});
