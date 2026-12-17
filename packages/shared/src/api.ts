import { z } from 'zod';
import {
  authResponseSchema,
  authUserSchema,
  loginRequestSchema,
  refreshRequestSchema,
} from './auth.js';

export const hotelSummarySchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  brand: z.string(),
  city: z.string(),
});
export type HotelSummary = z.infer<typeof hotelSummarySchema>;

/** The signed-in user and the hotels they can see (own hotel, owner portfolio, or all). */
export const meResponseSchema = authUserSchema.extend({
  hotels: z.array(hotelSummarySchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const hotelListResponseSchema = z.array(hotelSummarySchema);

export const adminUserListResponseSchema = z.array(authUserSchema);

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  database: z.literal('up'),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** GET /health of every service (spec 001): each check is up, otherwise the route answers 503. */
export const serviceHealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string().min(1),
  checks: z.record(z.string(), z.literal('up')),
});
export type ServiceHealthResponse = z.infer<typeof serviceHealthResponseSchema>;

export const errorResponseSchema = z.object({
  statusCode: z.number().int(),
  error: z.string(),
  message: z.string(),
  /** Validation details (400 only). */
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/**
 * Named schemas of the HTTP contract. The API publishes them as OpenAPI components under these
 * names; packages/api-client is generated from that document (web and mobile never hand-write
 * a request type).
 */
export const apiSchemas = {
  LoginRequest: loginRequestSchema,
  RefreshRequest: refreshRequestSchema,
  AuthUser: authUserSchema,
  AuthResponse: authResponseSchema,
  HotelSummary: hotelSummarySchema,
  MeResponse: meResponseSchema,
  HotelListResponse: hotelListResponseSchema,
  AdminUserListResponse: adminUserListResponseSchema,
  HealthResponse: healthResponseSchema,
  ErrorResponse: errorResponseSchema,
} as const;

export type ApiSchemaName = keyof typeof apiSchemas;
