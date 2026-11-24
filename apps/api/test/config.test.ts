import { describe, expect, it } from 'vitest';
import { loadApiConfig, parseDurationSeconds } from '../src/config.js';
import { TEST_SECRETS } from './helpers.js';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', ...TEST_SECRETS };

describe('API configuration', () => {
  it('applies the documented defaults', () => {
    const config = loadApiConfig(base);
    expect(config).toMatchObject({
      port: 4000,
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604_800,
      trustProxy: false,
      refreshCookie: { name: 'hotelia_refresh', path: '/api/auth', secure: false },
      rateLimits: { loginPerMinute: 5, loginIpPerMinute: 30, sessionPerMinute: 30 },
      docsEnabled: true,
      refreshReuseGraceSeconds: 10,
    });
  });

  it('production: secure cookie and no /docs by default', () => {
    const config = loadApiConfig({ ...base, NODE_ENV: 'production' });
    expect(config.refreshCookie.secure).toBe(true);
    expect(config.docsEnabled).toBe(false);
  });

  it('fails clearly when a JWT secret is missing, short or reused', () => {
    expect(() => loadApiConfig({ DATABASE_URL: base.DATABASE_URL })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => loadApiConfig({ ...base, JWT_REFRESH_SECRET: 'short' })).toThrow(
      /JWT_REFRESH_SECRET.*32/,
    );
    expect(() =>
      loadApiConfig({ ...base, JWT_REFRESH_SECRET: TEST_SECRETS.JWT_ACCESS_SECRET }),
    ).toThrow(/must differ/);
  });

  it('API_TRUST_PROXY: none or an exact hop count, anything else refused', () => {
    expect(loadApiConfig({ ...base, API_TRUST_PROXY: '2' }).trustProxy).toBe(2);
    for (const value of ['loopback', 'true', 'uniquelocal', '0']) {
      expect(() => loadApiConfig({ ...base, API_TRUST_PROXY: value }), value).toThrow(
        /exact number of trusted proxy hops/,
      );
    }
  });

  it('fails clearly without DATABASE_URL', () => {
    expect(() => loadApiConfig({ ...TEST_SECRETS })).toThrow(/DATABASE_URL/);
  });

  it('parses durations', () => {
    expect(parseDurationSeconds('15m')).toBe(900);
    expect(parseDurationSeconds('7d')).toBe(604_800);
    expect(parseDurationSeconds('45s')).toBe(45);
    expect(parseDurationSeconds('2h')).toBe(7200);
    expect(() => parseDurationSeconds('soon')).toThrow();
  });
});
