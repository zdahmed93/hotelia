/**
 * @hotelia/rag — retrieval for the procedures assistant (1.1, ADR 0002): PDF text by page,
 * passages, hybrid search in Qdrant.
 */
export { chunkPages, MAX_PASSAGE_CHARS } from './chunk.js';
export { extractPages, stripRepeatedLines } from './extract.js';
export { passageSchema, type PageText, type Passage } from './passage.js';
export { buildPassages } from './passages.js';
export { indexDocuments, type IndexOptions, type IndexReport } from './indexer.js';
export { readDocumentManifest, type ManifestEntry } from './manifest.js';
export {
  assertQdrantVersion,
  BM25_LANGUAGES,
  BM25_MODEL,
  collectionNameFor,
  MIN_QDRANT_VERSION,
  PassageStore,
  pointIdOf,
  type PassageEmbedder,
} from './store.js';
export { loadRagEnv, type RagEnv } from './config.js';
