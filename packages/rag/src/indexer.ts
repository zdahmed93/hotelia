import { buildPassages } from './passages.js';
import type { ManifestEntry } from './manifest.js';
import type { PassageEmbedder, PassageStore } from './store.js';

export interface IndexOptions {
  entries: readonly ManifestEntry[];
  readPdf: (path: string) => Promise<Uint8Array>;
  embeddings: PassageEmbedder;
  store: PassageStore;
}

export interface IndexReport {
  collection: string;
  documents: number;
  passages: number;
  /** Documents removed because `documents.json` no longer lists them. */
  removedDocuments: string[];
}

/**
 * Indexes the listed documents: passages, dense vectors, Qdrant's BM25. Idempotent: the same
 * input gives the same points; a modified document has its old passages removed; a document
 * no longer listed is removed.
 */
export async function indexDocuments(options: IndexOptions): Promise<IndexReport> {
  const { entries, readPdf, embeddings, store } = options;
  await store.assertServer();
  let passages = 0;
  for (const { document, path } of entries) {
    const own = await buildPassages(document, await readPdf(path));
    if (own.length === 0) continue;
    const vectors = await embeddings.embedDocuments(own.map((p) => p.text));
    await store.ensureCollection(vectors[0]?.length ?? 0);
    await store.replaceDocument(document.id, own, vectors);
    passages += own.length;
  }
  const listed = new Set(entries.map((e) => e.document.id));
  const removedDocuments = (await store.documentIds()).filter((id) => !listed.has(id));
  await store.removeDocuments(removedDocuments);
  return { collection: store.collection, documents: entries.length, passages, removedDocuments };
}
