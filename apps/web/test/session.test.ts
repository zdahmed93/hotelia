import { afterEach, describe, expect, it, vi } from 'vitest';

const OK = { accessToken: 'a', tokenType: 'Bearer', expiresIn: 900, user: {} };

/** Stubs fetch with a sequence of statuses for POST /api/auth/refresh. */
function stubRefresh(...statuses: number[]) {
  const fetchMock = vi.fn(async (request: Request) => {
    expect(new URL(request.url).pathname).toBe('/api/auth/refresh');
    const status = statuses.shift() ?? 500;
    return new Response(JSON.stringify(status === 200 ? OK : { statusCode: status }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('refreshSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.useRealTimers();
  });

  it('concurrent calls share a single POST /api/auth/refresh', async () => {
    const fetchMock = stubRefresh(200, 200);
    const { refreshSession, getAccessToken } = await import('@/lib/session');
    const [a, b] = await Promise.all([refreshSession(), refreshSession()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(getAccessToken()).toBe('a');
    // A later call starts a new refresh.
    await refreshSession();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('401: the session is over (resolves undefined)', async () => {
    stubRefresh(401);
    const { refreshSession, getAccessToken } = await import('@/lib/session');
    await expect(refreshSession()).resolves.toBeUndefined();
    expect(getAccessToken()).toBeUndefined();
  });

  it('409 (another tab refreshed a moment ago): retries once and gets the session', async () => {
    const fetchMock = stubRefresh(409, 200);
    const { refreshSession } = await import('@/lib/session');
    await expect(refreshSession()).resolves.toMatchObject({ accessToken: 'a' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([429, 500, 503])('%i: transient, rejects without ending the session', async (status) => {
    stubRefresh(status);
    const { refreshSession, SessionUnavailableError } = await import('@/lib/session');
    await expect(refreshSession()).rejects.toBeInstanceOf(SessionUnavailableError);
  });

  it('network error: transient as well', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const { refreshSession, SessionUnavailableError } = await import('@/lib/session');
    await expect(refreshSession()).rejects.toBeInstanceOf(SessionUnavailableError);
  });
});
