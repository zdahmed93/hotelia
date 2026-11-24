import { afterEach, describe, expect, it, vi } from 'vitest';

describe('refreshSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('concurrent calls share a single POST /api/auth/refresh', async () => {
    const fetchMock = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe('/api/auth/refresh');
      return new Response(
        JSON.stringify({ accessToken: 'a', tokenType: 'Bearer', expiresIn: 900, user: {} }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const { refreshSession, getAccessToken } = await import('@/lib/session');
    const [a, b] = await Promise.all([refreshSession(), refreshSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(getAccessToken()).toBe('a');
    // A later call starts a new refresh.
    await refreshSession();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
