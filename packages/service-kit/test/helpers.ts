import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';

/** A throwaway ES256 key pair and a signer, as the identity service will have. */
export async function testKeys(kid = 'test-key') {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' };
  return { privateKey, publicKey, jwks: { keys: [jwk] }, kid };
}

export const HOTEL = '0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8d9e';
export const USER = '0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8da0';

export interface SignOptions {
  key: CryptoKey;
  kid: string;
  claims?: Record<string, unknown>;
  expiresIn?: string | number;
  alg?: string;
}

/** Signs an access token like the identity service does (data-model.md, AccessTokenClaims). */
export function signAccessToken({
  key,
  kid,
  claims,
  expiresIn = '15m',
  alg = 'ES256',
}: SignOptions) {
  return new SignJWT({
    role: 'staff',
    hotelIds: [HOTEL],
    brands: ['AUR'],
    ...claims,
  })
    .setProtectedHeader({ alg, kid })
    .setSubject(USER)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}
