import { describe, expect, it } from 'vitest';
import { AGENTS_MD_MAX_BYTES, findSecrets, isForbiddenEnvFile } from './secrets.mjs';

// Fake keys are assembled at runtime: this file must not hold one, or the hook would block it.
const fake = (prefix, length, alphabet = 'aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xY') =>
  prefix + alphabet.repeat(Math.ceil(length / alphabet.length)).slice(0, length);

describe('isForbiddenEnvFile', () => {
  it('blocks every .env file but .env.example', () => {
    for (const path of ['.env', '.env.local', 'apps/web/.env.production', '.envrc']) {
      expect(isForbiddenEnvFile(path), path).toBe(true);
    }
    for (const path of [
      '.env.example',
      'docs/env.md',
      'src/env.ts',
      'packages/x/.environment.ts',
    ]) {
      expect(isForbiddenEnvFile(path), path).toBe(false);
    }
  });
});

describe('findSecrets', () => {
  it('finds the key formats of the providers', () => {
    expect(findSecrets(`key = "${fake('AI' + 'za', 35)}"`)).toContain('Google API key');
    expect(findSecrets(fake('gs' + 'k_', 52))).toContain('Groq API key');
    expect(findSecrets(fake('sk-or' + '-v1-', 64, '0123456789abcdef'))).toContain(
      'OpenRouter API key',
    );
    expect(findSecrets(fake('AK' + 'IA', 16, 'ABCDEFGHIJKLMNOP'))).toContain('AWS access key id');
    expect(findSecrets(`MISTRAL_API_` + `KEY=${fake('', 32)}`)).toContain(
      'API key assigned in clear',
    );
    expect(findSecrets('-----BEGIN ' + 'PRIVATE KEY-----')).toContain('private key');
  });

  it('accepts what the repository holds: empty variables, names, short placeholders', () => {
    expect(findSecrets('MISTRAL_API_KEY=\nGROQ_API_KEY=\nGOOGLE_API_KEY=')).toEqual([]);
    expect(findSecrets('const key = process.env.MISTRAL_API_KEY;')).toEqual([]);
    expect(findSecrets('LANGFUSE_SECRET_KEY=sk-lf-...')).toEqual([]);
    expect(findSecrets('Le rôle `agent` utilise Gemini Flash-Lite.')).toEqual([]);
    // Test and local secrets of the repository are not provider API keys.
    expect(
      findSecrets("JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',"),
    ).toEqual([]);
    expect(findSecrets('NEXTAUTH_SECRET: local-dev-only-nextauth-secret')).toEqual([]);
  });
});

describe('AGENTS.md size', () => {
  it('matches the per-file limit of Antigravity rules', () => {
    expect(AGENTS_MD_MAX_BYTES).toBe(24_000);
  });
});
