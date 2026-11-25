import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { procedureDocumentSchema, type ProcedureDocument } from '@hotelia/shared';
import { z } from 'zod';

/** A procedure document to index, with the absolute path of its PDF. */
export interface ManifestEntry {
  document: ProcedureDocument;
  path: string;
}

/**
 * Reads `documents.json` of a generated folder (packages/fixtures/generated). Only the
 * documents it lists are ever indexed: the schema accepts `documents/*.pdf` paths only, so the
 * trapped PDF of `eval/attacks/` can never get in.
 */
export async function readDocumentManifest(generatedDir: string): Promise<ManifestEntry[]> {
  const raw: unknown = JSON.parse(await readFile(join(generatedDir, 'documents.json'), 'utf8'));
  const documents = z.array(procedureDocumentSchema).parse(raw);
  return documents.map((document) => ({ document, path: join(generatedDir, document.file) }));
}
