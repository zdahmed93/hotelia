import { hash, verify, type Algorithm } from '@node-rs/argon2';

/**
 * argon2id with the OWASP minimum recommended parameters (19 MiB, 2 iterations, 1 lane).
 * Shared by the seed and the API so that both always hash the same way.
 */
// Algorithm is an ambient const enum, not usable as a value under verbatimModuleSyntax:
// 2 is Algorithm.Argon2id (asserted by the tests through the PHC prefix "$argon2id$").
const ARGON2ID: Algorithm = 2;

const OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

/** Constant-time check; a malformed stored hash is treated as a mismatch, never thrown. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}
