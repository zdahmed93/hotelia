import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWK,
} from 'jose';
import { JwtVerifier } from './auth/verifier.js';

/**
 * Test helpers (import from '@hotelia/service-kit/testing', never from app code): a throwaway
 * ES256 key pair, a verifier that trusts it, and a signer of access tokens shaped like identity's.
 */
export async function createTestAuth(kid = 'test-key') {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' };
  const jwks = { keys: [jwk] };
  return {
    jwks,
    verifier: new JwtVerifier(createLocalJWKSet(jwks)),
    sign: (claims: TestClaims, expiresIn: string | number = '15m') =>
      signTestToken(privateKey, kid, claims, expiresIn),
  };
}

export interface TestClaims {
  sub: string;
  role: 'staff' | 'gm' | 'owner' | 'admin';
  hotelIds: string[];
  brands: string[];
}

function signTestToken(
  key: CryptoKey,
  kid: string,
  claims: TestClaims,
  expiresIn: string | number,
) {
  const { sub, ...rest } = claims;
  return new SignJWT({ ...rest })
    .setProtectedHeader({ alg: 'ES256', kid })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}
