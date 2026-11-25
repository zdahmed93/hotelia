import type { ProcedureDocument } from '@hotelia/shared';
import { chunkPages } from './chunk.js';
import { extractPages } from './extract.js';
import type { Passage } from './passage.js';

/** The passages of one procedure PDF, ready to be embedded and indexed. */
export async function buildPassages(
  document: ProcedureDocument,
  pdf: Uint8Array,
): Promise<Passage[]> {
  return chunkPages(document, await extractPages(pdf));
}
