import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getEmbeddings, initTracing, resetLlmClient, shutdownTracing } from '@hotelia/llm';
import { QdrantClient } from '@qdrant/js-client-rest';
import { loadRagEnv } from '../config.js';
import { indexDocuments } from '../indexer.js';
import { readDocumentManifest } from '../manifest.js';
import { collectionNameFor, PassageStore } from '../store.js';

/**
 * `pnpm rag:reindex`: rebuilds the collection of the current embedding model from the
 * documents listed in `documents.json` (ADR 0001 point 8, ADR 0002). Explicit by design: a new
 * embedding model never reindexes silently. `--keep` updates the collection in place instead.
 */
const { values } = parseArgs({
  options: {
    generated: { type: 'string' },
    keep: { type: 'boolean', default: false },
  },
});
const generated = resolve(
  values.generated ?? fileURLToPath(new URL('../../../fixtures/generated', import.meta.url)),
);
if (!existsSync(join(generated, 'documents.json'))) {
  throw new Error(`No documents.json in ${generated}: run pnpm fixtures:generate first.`);
}

initTracing();
try {
  const env = loadRagEnv();
  const embeddings = getEmbeddings({ feature: '1.1' });
  const store = new PassageStore(
    new QdrantClient({ url: env.QDRANT_URL }),
    collectionNameFor(embeddings),
  );
  const started = Date.now();
  if (!values.keep) await store.drop();
  const report = await indexDocuments({
    entries: await readDocumentManifest(generated),
    readPdf: async (path) => new Uint8Array(await readFile(path)),
    embeddings,
    store,
  });
  console.log(
    `${values.keep ? 'Updated' : 'Rebuilt'} ${report.collection} with ${embeddings.spec}: ` +
      `${report.documents} documents, ${report.passages} passages` +
      (report.removedDocuments.length ? `, removed ${report.removedDocuments.join(', ')}` : '') +
      ` (${Date.now() - started} ms).`,
  );
} finally {
  // The LLM client keeps a Redis connection (quota counter): close it, or the process never ends.
  await resetLlmClient().catch(() => undefined);
  await shutdownTracing().catch(() => undefined);
}
