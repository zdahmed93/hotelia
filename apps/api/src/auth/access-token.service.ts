import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { userRoleSchema } from '@hotelia/shared';
import { z } from 'zod';
import type { ApiConfig } from '../config.js';
import { API_CONFIG } from '../tokens.js';
import type { AuthContext } from './auth-context.js';

const ISSUER = 'hotelia-api';
const AUDIENCE = 'hotelia';

const claimsSchema = z.object({
  sub: z.uuid(),
  role: userRoleSchema,
  hotelId: z.uuid().nullable(),
});

/** Short-lived (15 min) HS256 access tokens. Stateless: revocation happens at refresh. */
@Injectable()
export class AccessTokenService {
  private readonly jwt = new JwtService();

  constructor(@Inject(API_CONFIG) private readonly config: ApiConfig) {}

  sign(user: AuthContext): string {
    return this.jwt.sign(
      { role: user.role, hotelId: user.hotelId },
      {
        secret: this.config.accessTokenSecret,
        algorithm: 'HS256',
        subject: user.id,
        issuer: ISSUER,
        audience: AUDIENCE,
        expiresIn: this.config.accessTokenTtlSeconds,
      },
    );
  }

  /** Returns the caller, or undefined for any invalid, expired or foreign token. */
  verify(token: string): AuthContext | undefined {
    try {
      const payload: unknown = this.jwt.verify(token, {
        secret: this.config.accessTokenSecret,
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      const claims = claimsSchema.safeParse(payload);
      if (!claims.success) return undefined;
      return { id: claims.data.sub, role: claims.data.role, hotelId: claims.data.hotelId };
    } catch {
      return undefined;
    }
  }
}
