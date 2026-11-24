import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// Self-contained on purpose (no relative imports): drizzle-kit loads this file directly.

/** RBAC roles (SPEC, « Personas et rôles »). */
export const userRole = pgEnum('user_role', ['staff', 'gm', 'owner', 'admin']);

/** Client that holds a refresh token: web (httpOnly cookie) or mobile (expo-secure-store). */
export const clientType = pgEnum('client_type', ['web', 'mobile']);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const hotels = pgTable('hotels', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Stable business code, used by the fixtures and the seed (upsert key). */
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  brand: text('brand').notNull(),
  city: text('city').notNull(),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Always stored lower-case (check below), so uniqueness is case-insensitive. */
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    role: userRole('role').notNull(),
    /** Hotel of a staff member or a GM; null for owners (see owner_hotels) and admins. */
    hotelId: uuid('hotel_id').references(() => hotels.id, { onDelete: 'restrict' }),
    /** argon2id PHC string. */
    passwordHash: text('password_hash').notNull(),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check('users_email_lower_case', sql`${t.email} = lower(${t.email})`),
    index('users_hotel_idx').on(t.hotelId),
    check(
      'users_hotel_matches_role',
      sql`(${t.role} in ('staff', 'gm') and ${t.hotelId} is not null)
        or (${t.role} in ('owner', 'admin') and ${t.hotelId} is null)`,
    ),
  ],
);

/** Portfolio of an owner (franchisee): the hotels whose results they can read. */
export const ownerHotels = pgTable(
  'owner_hotels',
  {
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hotelId: uuid('hotel_id')
      .notNull()
      .references(() => hotels.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.hotelId] })],
);

/**
 * Refresh tokens: only an HMAC-SHA256 of the token (keyed with JWT_REFRESH_SECRET) is stored.
 * Rotation: each refresh revokes the presented token and issues a new one in the same family;
 * presenting an already rotated token revokes the whole family (reuse detection), except a
 * duplicate from the very client that rotated it, within a few seconds (concurrent tabs).
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    client: clientType('client').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    replacedById: uuid('replaced_by_id'),
    /** HMAC of the client IP and User-Agent that obtained this token (never stored in clear). */
    clientFingerprint: text('client_fingerprint'),
    createdAt: createdAt(),
  },
  (t) => [
    index('refresh_tokens_user_idx').on(t.userId),
    index('refresh_tokens_family_idx').on(t.familyId),
  ],
);

export type UserRole = (typeof userRole.enumValues)[number];
export type ClientType = (typeof clientType.enumValues)[number];
export type Hotel = typeof hotels.$inferSelect;
export type User = typeof users.$inferSelect;
export type RefreshToken = typeof refreshTokens.$inferSelect;
