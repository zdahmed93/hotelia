import { accessTokenClaimsSchema, authContextFromClaims, type AuthContext } from '@hotelia/shared';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

/**
 * Verifies the access tokens signed by the identity service (ES256 only), against its public keys
 * (JWKS). Every service verifies the caller itself, without calling identity on each request
 * (spec 001, FR-002; research R3). Any failure means "not authenticated": never an exception.
 */
export class JwtVerifier {
  constructor(private readonly keys: JWTVerifyGetKey) {}

  /** JWKS fetched from identity, cached 10 minutes, refetched for an unknown `kid`. */
  static fromJwksUrl(url: string): JwtVerifier {
    return new JwtVerifier(
      createRemoteJWKSet(new URL(url), { cacheMaxAge: 600_000, timeoutDuration: 3000 }),
    );
  }

  async verify(token: string): Promise<AuthContext | undefined> {
    if (!token) return undefined;
    try {
      const { payload } = await jwtVerify(token, this.keys, { algorithms: ['ES256'] });
      const claims = accessTokenClaimsSchema.safeParse(payload);
      return claims.success ? authContextFromClaims(claims.data) : undefined;
    } catch {
      return undefined;
    }
  }
}
