import { describe, expect, it } from 'vitest';
import { accessTokenClaimsSchema, authContextFromClaims } from '../src/index.js';

/** data-model.md, AccessTokenClaims (spec 001, research R3). */
const HOTEL = '0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8d9e';
const HOTEL_2 = '0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8d9f';
const USER = '0193f5a2-7c1e-7b8a-9d2f-4e5a6b7c8da0';
const base = { sub: USER, iat: 1_800_000_000, exp: 1_800_000_900 };

describe('access token claims', () => {
  it('accepts a staff member with one hotel and its brand', () => {
    const claims = accessTokenClaimsSchema.parse({
      ...base,
      role: 'staff',
      hotelIds: [HOTEL],
      brands: ['AUR'],
    });
    expect(claims.role).toBe('staff');
  });

  it('requires exactly one hotel for staff and gm', () => {
    for (const role of ['staff', 'gm'] as const) {
      expect(
        accessTokenClaimsSchema.safeParse({ ...base, role, hotelIds: [], brands: [] }).success,
      ).toBe(false);
      expect(
        accessTokenClaimsSchema.safeParse({
          ...base,
          role,
          hotelIds: [HOTEL, HOTEL_2],
          brands: ['AUR'],
        }).success,
      ).toBe(false);
    }
  });

  it('gives an owner the hotels and brands of the portfolio', () => {
    expect(
      accessTokenClaimsSchema.safeParse({
        ...base,
        role: 'owner',
        hotelIds: [HOTEL, HOTEL_2],
        brands: ['AUR', 'ESC'],
      }).success,
    ).toBe(true);
  });

  it('gives an admin no hotel and no brand (empty means all)', () => {
    expect(
      accessTokenClaimsSchema.safeParse({ ...base, role: 'admin', hotelIds: [], brands: [] })
        .success,
    ).toBe(true);
    expect(
      accessTokenClaimsSchema.safeParse({
        ...base,
        role: 'admin',
        hotelIds: [HOTEL],
        brands: ['AUR'],
      }).success,
    ).toBe(false);
  });

  it('rejects an unknown role, an unknown brand, a non-uuid subject and duplicate brands', () => {
    const ok = { ...base, role: 'gm', hotelIds: [HOTEL], brands: ['AUR'] };
    expect(accessTokenClaimsSchema.safeParse({ ...ok, role: 'root' }).success).toBe(false);
    expect(accessTokenClaimsSchema.safeParse({ ...ok, brands: ['XYZ'] }).success).toBe(false);
    expect(accessTokenClaimsSchema.safeParse({ ...ok, sub: 'lea' }).success).toBe(false);
    expect(accessTokenClaimsSchema.safeParse({ ...ok, brands: ['AUR', 'AUR'] }).success).toBe(
      false,
    );
  });

  it('turns claims into the auth context used by every service', () => {
    const claims = accessTokenClaimsSchema.parse({
      ...base,
      role: 'gm',
      hotelIds: [HOTEL],
      brands: ['AUR'],
    });
    expect(authContextFromClaims(claims)).toEqual({
      id: USER,
      role: 'gm',
      hotelIds: [HOTEL],
      brands: ['AUR'],
    });
  });
});
