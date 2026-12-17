import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadServiceConfig } from '../src/index.js';

/** Common configuration of a service: `<PREFIX>_PORT`, `<PREFIX>_DATABASE_URL`, JWKS, tracing. */
const env = {
  KNOWLEDGE_PORT: '4030',
  KNOWLEDGE_DATABASE_URL: 'postgresql://svc_knowledge:x@localhost:5432/hotelia',
  JWT_PUBLIC_JWKS_URL: 'http://localhost:4010/.well-known/jwks.json',
  OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
  KAFKA_BROKERS: 'localhost:9092',
};

describe('loadServiceConfig', () => {
  it('reads the prefixed port and database URL and the shared settings', () => {
    expect(loadServiceConfig('knowledge', env)).toMatchObject({
      service: 'knowledge',
      port: 4030,
      databaseUrl: env.KNOWLEDGE_DATABASE_URL,
      jwksUrl: env.JWT_PUBLIC_JWKS_URL,
      kafkaBrokers: ['localhost:9092'],
    });
  });

  it('derives the prefix from a dashed service name', () => {
    const config = loadServiceConfig('llm-gateway', {
      ...env,
      LLM_GATEWAY_PORT: '4020',
      LLM_GATEWAY_DATABASE_URL: 'postgresql://svc_llm_gateway:x@localhost:5432/hotelia',
    });
    expect(config.port).toBe(4020);
  });

  it('fails with a clear message when a required variable is missing or invalid', () => {
    expect(() => loadServiceConfig('knowledge', { ...env, KNOWLEDGE_DATABASE_URL: '' })).toThrow(
      /KNOWLEDGE_DATABASE_URL/,
    );
    expect(() =>
      loadServiceConfig('knowledge', { ...env, KNOWLEDGE_DATABASE_URL: 'mysql://x' }),
    ).toThrow(/postgresql/);
    expect(() => loadServiceConfig('knowledge', { ...env, KNOWLEDGE_PORT: '99999' })).toThrow(
      /KNOWLEDGE_PORT/,
    );
  });

  it('adds the service-specific variables', () => {
    const config = loadServiceConfig(
      'knowledge',
      { ...env, QDRANT_URL: 'http://localhost:6333' },
      {
        QDRANT_URL: z.url(),
      },
    );
    expect(config.extra.QDRANT_URL).toBe('http://localhost:6333');
  });
});
