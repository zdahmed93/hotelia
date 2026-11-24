import { z } from 'zod';

const UNITS: Readonly<Record<string, number>> = { s: 1, m: 60, h: 3600, d: 86_400 };

/** '45s' | '15m' | '2h' | '7d' → seconds. */
export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  const unit = match?.[2] ? UNITS[match[2]] : undefined;
  if (!match?.[1] || unit === undefined) {
    throw new Error(`Invalid duration "${value}" (expected e.g. 45s, 15m, 2h, 7d)`);
  }
  return Number(match[1]) * unit;
}

const duration = z
  .string()
  .trim()
  .transform((value, ctx) => {
    try {
      return parseDurationSeconds(value);
    } catch (error) {
      ctx.addIssue({ code: 'custom', message: (error as Error).message });
      return z.NEVER;
    }
  });

const secret = (name: string) =>
  z
    .string({ error: `${name} is not set (generate one with: openssl rand -base64 48)` })
    .trim()
    .min(32, `${name} must be at least 32 characters (openssl rand -base64 48)`);

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: z
      .string({ error: 'DATABASE_URL is not set (see .env.example)' })
      .trim()
      .refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL must be a postgresql:// URL'),
    JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),
    JWT_ACCESS_TTL: duration.default(900),
    JWT_REFRESH_TTL: duration.default(604_800),
    /**
     * Which X-Forwarded-For entries describe the real client IP (used by the rate limiter).
     * `none` (default): the header is ignored, the TCP peer is the client. The Next.js rewrite
     * forwards a browser-supplied X-Forwarded-For unchanged, so it can never be trusted.
     * A number N trusts exactly N proxies that each append the address they saw (deployment:
     * 2 for Vercel, which overwrites the client header, then Caddy; checked in phase 15).
     */
    API_TRUST_PROXY: z
      .string()
      .trim()
      .default('none')
      .refine((v) => v === 'none' || /^[1-9]$/.test(v), {
        message:
          'API_TRUST_PROXY must be "none" or the exact number of trusted proxy hops (1-9); ' +
          'values such as "loopback" let a browser forge its IP through the Next.js rewrite',
      })
      .transform((v) => (v === 'none' ? false : Number(v))),
    AUTH_COOKIE_SECURE: bool.optional(),
    /** Path of the refresh cookie as seen by the browser (through the /api/* rewrite). */
    AUTH_REFRESH_COOKIE_PATH: z.string().trim().startsWith('/').default('/api/auth'),
    /** Login attempts per account and client IP. */
    AUTH_LOGIN_LIMIT_PER_MIN: z.coerce.number().int().positive().default(5),
    /** Login attempts per client IP, all accounts (password spraying, shared hotel IP). */
    AUTH_LOGIN_IP_LIMIT_PER_MIN: z.coerce.number().int().positive().default(30),
    AUTH_SESSION_LIMIT_PER_MIN: z.coerce.number().int().positive().default(30),
    API_DOCS_ENABLED: bool.optional(),
    /**
     * A refresh token presented again within N seconds of its rotation is refused without
     * revoking the session (two tabs, or React strict mode, refreshing at the same time).
     * Later reuse means theft: the whole session is revoked.
     */
    AUTH_REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(60).default(10),
  })
  .refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
    path: ['JWT_REFRESH_SECRET'],
  });

export interface ApiConfig {
  port: number;
  databaseUrl: string;
  accessTokenSecret: string;
  refreshTokenSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  /** false: ignore X-Forwarded-For; N: trust exactly N appending proxies. */
  trustProxy: false | number;
  refreshCookie: { name: string; path: string; secure: boolean };
  rateLimits: { loginPerMinute: number; loginIpPerMinute: number; sessionPerMinute: number };
  docsEnabled: boolean;
  refreshReuseGraceSeconds: number;
}

/** Validates the environment once at startup; fails with every problem listed. */
export function loadApiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid API configuration:\n${z.prettifyError(result.error)}`);
  }
  const e = result.data;
  const production = e.NODE_ENV === 'production';
  return {
    port: e.API_PORT,
    databaseUrl: e.DATABASE_URL,
    accessTokenSecret: e.JWT_ACCESS_SECRET,
    refreshTokenSecret: e.JWT_REFRESH_SECRET,
    accessTokenTtlSeconds: e.JWT_ACCESS_TTL,
    refreshTokenTtlSeconds: e.JWT_REFRESH_TTL,
    trustProxy: e.API_TRUST_PROXY,
    refreshCookie: {
      name: 'hotelia_refresh',
      path: e.AUTH_REFRESH_COOKIE_PATH,
      secure: e.AUTH_COOKIE_SECURE ?? production,
    },
    rateLimits: {
      loginPerMinute: e.AUTH_LOGIN_LIMIT_PER_MIN,
      loginIpPerMinute: e.AUTH_LOGIN_IP_LIMIT_PER_MIN,
      sessionPerMinute: e.AUTH_SESSION_LIMIT_PER_MIN,
    },
    docsEnabled: e.API_DOCS_ENABLED ?? !production,
    refreshReuseGraceSeconds: e.AUTH_REFRESH_REUSE_GRACE_SECONDS,
  };
}
