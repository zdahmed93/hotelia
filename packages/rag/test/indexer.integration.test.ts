import { generateDataset, renderFiles } from '@hotelia/fixtures';
import { createTestLlmClient } from '@hotelia/llm/testing';
import type { ProcedureDocument } from '@hotelia/shared';
import { QdrantClient } from '@qdrant/js-client-rest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BM25_MODEL, buildPassages, indexDocuments, PassageStore } from '../src/index.js';

const url = process.env.QDRANT_URL ?? 'http://localhost:6333';
const reachable = await fetch(url, { signal: AbortSignal.timeout(1500) }).then(
  (r) => r.ok,
  () => false,
);

const dataset = generateDataset();
const files = new Map((await renderFiles(dataset)).map((f) => [f.path, f.content]));
const documents: ProcedureDocument[] = dataset.documents.map(({ content: _, ...d }) => d);
const entries = documents.map((document) => ({ document, path: document.file }));
const readPdf = (path: string) => Promise.resolve(files.get(path) as Uint8Array);
const embeddings = createTestLlmClient().getEmbeddings();
/** One collection per test run: two runs at the same time never share it. */
const collection = `test_standards__${process.env.HOTELIA_TEST_RUN ?? process.pid}`;
const client = new QdrantClient({ url });
const store = new PassageStore(client, collection);

const passagesOf = async (id: string) => {
  const d = documents.find((x) => x.id === id);
  if (!d) throw new Error(id);
  return buildPassages(d, files.get(d.file) as Uint8Array);
};

describe.skipIf(!reachable)('indexing into Qdrant', () => {
  beforeAll(async () => {
    await store.drop();
  });
  afterAll(async () => {
    await store.drop();
  });

  it('indexes every passage of the listed documents, with its metadata', async () => {
    const report = await indexDocuments({ entries, readPdf, embeddings, store });
    let expected = 0;
    for (const d of documents) expected += (await passagesOf(d.id)).length;
    expect(report).toMatchObject({ collection, documents: documents.length, passages: expected });
    expect(await store.count()).toBe(expected);
    const [point] = (await client.scroll(collection, { limit: 1, with_payload: true })).points;
    expect(point?.payload).toMatchObject({
      documentId: expect.any(String),
      page: expect.any(Number),
    });
  });

  it('finds the lost room card on page 12 with Qdrant’s own BM25 alone', async () => {
    const { points } = await client.query(collection, {
      query: {
        text: 'carte de chambre perdue',
        model: BM25_MODEL,
        options: { language: 'french' },
      },
      using: 'bm25',
      limit: 3,
      with_payload: true,
    });
    expect(points[0]?.payload).toMatchObject({ documentId: 'procedure-securite', page: 12 });
  });

  it('is idempotent: indexing again changes nothing', async () => {
    const before = await store.count();
    await indexDocuments({ entries, readPdf, embeddings, store });
    expect(await store.count()).toBe(before);
  });

  it('replaces the passages of a modified document, without leftovers', async () => {
    const security = entries.find((e) => e.document.id === 'procedure-securite');
    if (!security) throw new Error('security procedure missing');
    // The security procedure now holds the 2 pages of the lost and found procedure.
    const shorter = {
      document: { ...security.document, version: 'v5.0', pages: 2 },
      path: 'documents/objets-trouves.pdf',
    };
    await indexDocuments({
      entries: entries.map((e) => (e === security ? shorter : e)),
      readPdf,
      embeddings,
      store,
    });
    expect(await store.count('procedure-securite')).toBe(
      (await passagesOf('objets-trouves')).length,
    );
  });

  it('removes the documents no longer listed', async () => {
    const kept = entries.filter((e) => e.document.id !== 'politique-relogement');
    const report = await indexDocuments({ entries: kept, readPdf, embeddings, store });
    expect(report.removedDocuments).toEqual(['politique-relogement']);
    expect(await store.count('politique-relogement')).toBe(0);
  });

  it('refuses to mix vectors of another size in an existing collection', async () => {
    const wider = {
      collectionSuffix: embeddings.collectionSuffix,
      embedDocuments: (texts: string[]) => Promise.resolve(texts.map(() => Array(16).fill(0.1))),
    };
    await expect(
      indexDocuments({ entries: entries.slice(0, 1), readPdf, embeddings: wider, store }),
    ).rejects.toThrow(/rag:reindex/);
  });
});
