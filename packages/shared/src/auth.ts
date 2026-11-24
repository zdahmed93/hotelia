import { z } from 'zod';

/** RBAC roles (docs/SPEC.md, « Personas et rôles »). */
export const userRoleSchema = z.enum(['staff', 'gm', 'owner', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/**
 * Who holds the refresh token: `web` gets it in an httpOnly cookie (same domain through the
 * Next.js /api/* rewrite), `mobile` gets it in the response body (stored in expo-secure-store).
 */
export const clientTypeSchema = z.enum(['web', 'mobile']);
export type ClientType = z.infer<typeof clientTypeSchema>;

export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(256),
  client: clientTypeSchema.default('web'),
});
export type LoginRequest = z.input<typeof loginRequestSchema>;

/** Web: the token comes from the cookie (body empty). Mobile: the token is in the body. */
export const refreshRequestSchema = z
  .object({
    client: clientTypeSchema.default('web'),
    refreshToken: z.string().min(1).max(512).optional(),
  })
  .refine((v) => v.client === 'web' || v.refreshToken !== undefined, {
    message: 'refreshToken is required for the mobile client',
    path: ['refreshToken'],
  });
export type RefreshRequest = z.input<typeof refreshRequestSchema>;

export const authUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  role: userRoleSchema,
  /** Hotel of a staff member or GM; null for owners and admins. */
  hotelId: z.uuid().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  /** Access token lifetime, in seconds. */
  expiresIn: z.number().int().positive(),
  user: authUserSchema,
  /** Mobile client only; the web client receives it as an httpOnly cookie. */
  refreshToken: z.string().optional(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;
