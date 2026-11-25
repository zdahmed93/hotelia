/**
 * @hotelia/rag — retrieval for the procedures assistant (1.1, ADR 0002): PDF text by page,
 * passages, hybrid search in Qdrant.
 */
export { chunkPages, MAX_PASSAGE_CHARS } from './chunk.js';
export { extractPages, stripRepeatedLines } from './extract.js';
export { passageSchema, type PageText, type Passage } from './passage.js';
export { buildPassages } from './passages.js';
