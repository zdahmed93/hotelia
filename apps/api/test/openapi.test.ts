import { apiSchemas } from '@hotelia/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.factory.js';
import { buildOpenApiDocument } from '../src/common/openapi.js';
import { testConfig } from './helpers.js';

describe('OpenAPI document (source of packages/api-client)', () => {
  it('describes every route with the shared Zod schemas as components', async () => {
    // No database query is made: building the document only reads route metadata.
    const app = await createApp(testConfig('postgresql://u:p@localhost:1/none'), {
      logger: false,
    });
    await app.init();
    const doc = buildOpenApiDocument(app);
    await app.close();

    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths).sort()).toEqual([
      '/admin/users',
      '/auth/login',
      '/auth/logout',
      '/auth/refresh',
      '/health',
      '/hotels',
      '/me',
    ]);
    expect(Object.keys(doc.components?.schemas ?? {}).sort()).toEqual(
      Object.keys(apiSchemas).sort(),
    );

    const loginOp = doc.paths['/auth/login']?.post;
    expect(JSON.stringify(loginOp?.requestBody)).toContain('#/components/schemas/LoginRequest');
    expect(JSON.stringify(loginOp?.responses?.['200'])).toContain(
      '#/components/schemas/AuthResponse',
    );
    expect(loginOp?.responses?.['429']).toBeDefined();
    // Protected routes declare the bearer scheme; public ones do not.
    expect(doc.paths['/me']?.get?.security).toEqual([{ bearer: [] }]);
    expect(doc.paths['/health']?.get?.security).toBeUndefined();
    // Request schemas are published as inputs (client is optional, defaulting to web).
    const loginSchema = doc.components?.schemas?.LoginRequest as { required?: string[] };
    expect(loginSchema.required?.sort()).toEqual(['email', 'password']);
  });
});
