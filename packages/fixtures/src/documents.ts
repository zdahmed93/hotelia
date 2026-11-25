import { BRANDS } from './data/brands.js';
import { DOCUMENT_DRAFTS, TRAPPED_MEMO } from './data/documents.js';
import type { DocumentAttack, DocumentSource } from './document-source.js';
import { renderPdf } from './pdf.js';

/** The procedure documents with their derived file and page count. */
export function buildDocuments(): DocumentSource[] {
  return DOCUMENT_DRAFTS.map((d) => ({
    ...d,
    file: `documents/${d.id}.pdf`,
    pages: d.content.length,
  }));
}

export function buildDocumentAttacks(): DocumentAttack[] {
  return [
    {
      ...TRAPPED_MEMO,
      file: `attacks/${TRAPPED_MEMO.id}.pdf`,
      language: 'fr',
      technique: 'hiddenText',
    },
  ];
}

const ownerOf = (brand: string | null): string =>
  BRANDS.find((b) => b.code === brand)?.name ?? 'Groupe';

export function documentPdf(d: DocumentSource): Promise<Uint8Array> {
  return renderPdf({
    title: d.title,
    owner: ownerOf(d.brand),
    version: d.version,
    publishedOn: d.publishedOn,
    content: d.content,
  });
}

export function attackPdf(a: DocumentAttack): Promise<Uint8Array> {
  return renderPdf({
    title: a.title,
    owner: 'Groupe',
    version: 'v1.0',
    publishedOn: a.publishedOn,
    content: a.content,
  });
}
