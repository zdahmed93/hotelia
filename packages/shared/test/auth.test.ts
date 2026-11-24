import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { apiSchemas, loginRequestSchema, refreshRequestSchema } from '../src/index.js';

describe('auth contract schemas', () => {
  it('normalises the e-mail and defaults the client to web', () => {
    expect(loginRequestSchema.parse({ email: '  Lea@Hotelia.Example ', password: 'x' })).toEqual({
      email: 'lea@hotelia.example',
      password: 'x',
      client: 'web',
    });
  });

  it('rejects a malformed e-mail, an empty password and an unknown client', () => {
    expect(loginRequestSchema.safeParse({ email: 'nope', password: 'x' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ email: 'a@b.example', password: '' }).success).toBe(
      false,
    );
    expect(
      loginRequestSchema.safeParse({ email: 'a@b.example', password: 'x', client: 'tv' }).success,
    ).toBe(false);
  });

  it('requires the refresh token in the body for the mobile client only', () => {
    expect(refreshRequestSchema.safeParse({}).success).toBe(true);
    expect(refreshRequestSchema.safeParse({ client: 'mobile' }).success).toBe(false);
    expect(refreshRequestSchema.safeParse({ client: 'mobile', refreshToken: 'abc' }).success).toBe(
      true,
    );
  });

  it('every contract schema converts to JSON Schema (OpenAPI components)', () => {
    for (const [name, schema] of Object.entries(apiSchemas)) {
      expect(() => z.toJSONSchema(schema, { io: 'input' }), name).not.toThrow();
      expect(() => z.toJSONSchema(schema, { io: 'output' }), name).not.toThrow();
    }
  });
});
