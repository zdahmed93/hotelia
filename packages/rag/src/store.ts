import { createHash } from 'node:crypto';
import type { DocumentLanguage } from '@hotelia/shared';
import type { QdrantClient } from '@qdrant/js-client-rest';
import type { Passage } from './passage.js';

/** Qdrant's own BM25 model (ADR 0002): sparse vectors computed by the server. */
export const BM25_MODEL = 'qdrant/bm25';
/** First Qdrant version whose open-source server runs the BM25 model. */
export const MIN_QDRANT_VERSION = '1.15.3';
/** Stemming and stopwords of Qdrant's BM25, by document language. */
export const BM25_LANGUAGES: Record<DocumentLanguage, string> = {
  fr: 'french',
  en: 'english',
  es: 'spanish',
};

const DENSE = 'dense';
const SPARSE = 'bm25';
const UPSERT_BATCH = 64;

/** What the indexer needs from an embedding model (`HoteliaEmbeddings` of @hotelia/llm). */
export interface PassageEmbedder {
  /** Model name made safe for a collection name, e.g. `mistral-embed`. */
  readonly collectionSuffix: string;
  embedDocuments(texts: string[]): Promise<number[][]>;
}

/** One collection per embedding model: vectors of two models are never mixed (ADR 0001, 8). */
export const collectionNameFor = (embedder: Pick<PassageEmbedder, 'collectionSuffix'>): string =>
  `standards__${embedder.collectionSuffix}`;

/** Qdrant point ids are UUIDs: a stable one from the passage id (SHA-1, version 5 layout). */
export function pointIdOf(passageId: string): string {
  const h = createHash('sha1').update(passageId).digest('hex');
  const variant = ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}

export function assertQdrantVersion(version: string): void {
  const parse = (v: string) => v.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [a = 0, b = 0, c = 0] = parse(version);
  const [x = 0, y = 0, z = 0] = parse(MIN_QDRANT_VERSION);
  const older = a !== x ? a < x : b !== y ? b < y : c < z;
  if (older) {
    throw new Error(
      `Qdrant ${version} is too old: the hybrid search needs Qdrant ${MIN_QDRANT_VERSION} or later for its BM25 model (ADR 0002). Update the image in docker-compose.yml.`,
    );
  }
}

/** The passages of the procedures in one Qdrant collection: dense vector + Qdrant's BM25. */
export class PassageStore {
  constructor(
    readonly client: QdrantClient,
    readonly collection: string,
  ) {}

  async assertServer(): Promise<void> {
    assertQdrantVersion((await this.client.versionInfo()).version);
  }

  async exists(): Promise<boolean> {
    return (await this.client.collectionExists(this.collection)).exists;
  }

  /** Creates the collection, or checks that the existing one has vectors of this size. */
  async ensureCollection(dimensions: number): Promise<void> {
    if (await this.exists()) {
      const info = await this.client.getCollection(this.collection);
      const vectors = info.config.params.vectors;
      const size =
        vectors && typeof vectors === 'object' && DENSE in vectors
          ? (vectors as Record<string, { size: number }>)[DENSE]?.size
          : undefined;
      if (size !== dimensions) {
        throw new Error(
          `Collection ${this.collection} holds ${size ?? 'unknown'}-dimension vectors, the embedding model gives ${dimensions}: run pnpm rag:reindex.`,
        );
      }
      return;
    }
    await this.client.createCollection(this.collection, {
      vectors: { [DENSE]: { size: dimensions, distance: 'Cosine' } },
      sparse_vectors: { [SPARSE]: { modifier: 'idf' } },
    });
    for (const field of ['documentId', 'brand', 'roles', 'language']) {
      await this.client.createPayloadIndex(this.collection, {
        field_name: field,
        field_schema: 'keyword',
        wait: true,
      });
    }
  }

  /** Writes the passages of one document, then removes its passages that no longer exist. */
  async replaceDocument(
    documentId: string,
    passages: readonly Passage[],
    vectors: readonly number[][],
  ): Promise<void> {
    const ids = passages.map((p) => pointIdOf(p.id));
    for (let i = 0; i < passages.length; i += UPSERT_BATCH) {
      await this.client.upsert(this.collection, {
        wait: true,
        points: passages.slice(i, i + UPSERT_BATCH).map((p, j) => ({
          id: ids[i + j] ?? pointIdOf(p.id),
          vector: {
            [DENSE]: vectors[i + j] ?? [],
            [SPARSE]: {
              text: p.text,
              model: BM25_MODEL,
              options: { language: BM25_LANGUAGES[p.language] },
            },
          },
          payload: { ...p, passageId: p.id },
        })),
      });
    }
    await this.client.delete(this.collection, {
      wait: true,
      filter: {
        must: [{ key: 'documentId', match: { value: documentId } }],
        must_not: [{ has_id: ids }],
      },
    });
  }

  /** Ids of the documents present in the collection. */
  async documentIds(): Promise<string[]> {
    if (!(await this.exists())) return [];
    const { hits } = await this.client.facet(this.collection, {
      key: 'documentId',
      limit: 10_000,
      exact: true,
    });
    return hits.map((h) => String(h.value)).sort();
  }

  async removeDocuments(documentIds: readonly string[]): Promise<void> {
    if (documentIds.length === 0) return;
    await this.client.delete(this.collection, {
      wait: true,
      filter: { must: [{ key: 'documentId', match: { any: [...documentIds] } }] },
    });
  }

  async count(documentId?: string): Promise<number> {
    if (!(await this.exists())) return 0;
    const { count } = await this.client.count(this.collection, {
      exact: true,
      ...(documentId
        ? { filter: { must: [{ key: 'documentId', match: { value: documentId } }] } }
        : {}),
    });
    return count;
  }

  async drop(): Promise<void> {
    if (await this.exists()) await this.client.deleteCollection(this.collection);
  }
}
