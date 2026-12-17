import { z } from 'zod';
import { userRoleSchema, type UserRole } from './auth.js';
import { brandCodeSchema, type BrandCode } from './domain/hotel.js';

/**
 * Claims of the access token signed by the identity service (ES256, 15 min) and verified by every
 * service through the JWKS (spec 001, research R3; data-model.md, AccessTokenClaims).
 * - staff, gm: exactly one hotel and its brand;
 * - owner: the hotels and brands of the portfolio;
 * - admin: no hotel and no brand, meaning all of them.
 */
export const accessTokenClaimsSchema = z
  .object({
    sub: z.uuid(),
    role: userRoleSchema,
    hotelIds: z.array(z.uuid()),
    brands: z.array(brandCodeSchema),
    iat: z.number().int().nonnegative(),
    exp: z.number().int().positive(),
  })
  .refine((c) => new Set(c.hotelIds).size === c.hotelIds.length, {
    message: 'hotelIds must not contain duplicates',
    path: ['hotelIds'],
  })
  .refine((c) => new Set(c.brands).size === c.brands.length, {
    message: 'brands must not contain duplicates',
    path: ['brands'],
  })
  .refine((c) => (c.role === 'staff' || c.role === 'gm' ? c.hotelIds.length === 1 : true), {
    message: 'staff and gm have exactly one hotel',
    path: ['hotelIds'],
  })
  .refine((c) => (c.role === 'admin' ? c.hotelIds.length === 0 && c.brands.length === 0 : true), {
    message: 'admin has no hotel and no brand (empty means all)',
    path: ['role'],
  });
export type AccessTokenClaims = z.infer<typeof accessTokenClaimsSchema>;

/** What a service knows about the caller, from the verified access token. */
export interface AuthContext {
  id: string;
  role: UserRole;
  /** Hotels in the caller's scope; empty for admin (all hotels). */
  hotelIds: string[];
  /** Brands in the caller's scope; empty for admin (all brands). */
  brands: BrandCode[];
}

export function authContextFromClaims(claims: AccessTokenClaims): AuthContext {
  return {
    id: claims.sub,
    role: claims.role,
    hotelIds: claims.hotelIds,
    brands: claims.brands,
  };
}
