import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestLlmClient } from '@hotelia/llm/testing';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertQdrantVersion,
  BM25_LANGUAGES,
  collectionNameFor,
  pointIdOf,
  readDocumentManifest,
} from '../src/index.js';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const entry = {
  id: 'procedure-securite',
  file: 'documents/procedure-securite.pdf',
  title: 'Procédure sécurité des hôtels du groupe',
  brand: null,
  roles: ['staff', 'gm', 'owner', 'admin'],
  language: 'fr',
  topic: 'security',
  version: 'v4.2',
  publishedOn: '2026-03-02',
  pages: 14,
};

async function generatedDir(documents: unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hotelia-rag-'));
  dirs.push(dir);
  await mkdir(join(dir, 'documents'));
  await writeFile(join(dir, 'documents.json'), JSON.stringify(documents));
  return dir;
}

describe('readDocumentManifest', () => {
  it('reads documents.json and resolves each PDF in the generated folder', async () => {
    const dir = await generatedDir([entry]);
    const [first] = await readDocumentManifest(dir);
    expect(first?.document).toEqual(entry);
    expect(first?.path).toBe(join(dir, 'documents/procedure-securite.pdf'));
  });

  it('refuses a document outside documents/ (the trapped PDF lives under eval/)', async () => {
    const dir = await generatedDir([{ ...entry, file: 'eval/attacks/note.pdf' }]);
    await expect(readDocumentManifest(dir)).rejects.toThrow();
  });
});

describe('collection and points', () => {
  it('names the collection after the embedding model', () => {
    expect(collectionNameFor(createTestLlmClient().getEmbeddings())).toBe('standards__embed');
    const mistral = createTestLlmClient({ LLM_EMBEDDING: 'fake:mistral-embed' }).getEmbeddings();
    expect(collectionNameFor(mistral)).toBe('standards__mistral-embed');
  });

  it('derives a stable UUID from each passage id', () => {
    const id = pointIdOf('procedure-securite:v4.2:p12:1');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(pointIdOf('procedure-securite:v4.2:p12:1')).toBe(id);
    expect(pointIdOf('procedure-securite:v4.2:p12:2')).not.toBe(id);
  });

  it('needs Qdrant 1.15.3 or later for its server-side BM25', () => {
    expect(() => assertQdrantVersion('1.20.2')).not.toThrow();
    expect(() => assertQdrantVersion('1.15.3')).not.toThrow();
    expect(() => assertQdrantVersion('1.15.2')).toThrow(/1\.15\.3/);
    expect(() => assertQdrantVersion('1.9.0')).toThrow(/1\.15\.3/);
  });

  it('maps each document language to a BM25 language of Qdrant', () => {
    expect(BM25_LANGUAGES).toEqual({ fr: 'french', en: 'english', es: 'spanish' });
  });
});
