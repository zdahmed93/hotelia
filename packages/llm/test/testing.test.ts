import { describe, expect, it } from 'vitest';
import { createTestLlmClient, fakeEmbedding } from '../src/testing.js';

describe('createTestLlmClient', () => {
  it('embeds with the fake provider, without any key in the environment', async () => {
    const client = createTestLlmClient();
    const embeddings = client.getEmbeddings();
    expect(embeddings.spec).toBe('fake:embed');
    expect(embeddings.collectionSuffix).toBe('embed');
    expect(await embeddings.embedQuery('carte perdue')).toEqual(fakeEmbedding('carte perdue'));
  });

  it('lets a test override a role', () => {
    const client = createTestLlmClient({ LLM_EMBEDDING: 'fake:other-embed' });
    expect(client.getEmbeddings().collectionSuffix).toBe('other-embed');
  });
});
