import { describe, expect, it, vi } from 'vitest';
import createClient from 'openapi-fetch';
import { authMiddleware, createApiClient, type AuthHandlers } from '../src/index.js';

type Handler = (request: Request) => Response | Promise<Response>;

/** A fake API: records every request, answers with the handler. */
function fakeFetch(handler: Handler) {
  const calls: { url: string; authorization: string | null; body: string }[] = [];
  const fetch = vi.fn(async (input: Request) => {
    calls.push({
      url: new URL(input.url).pathname,
      authorization: input.headers.get('authorization'),
      body: await input.clone().text(),
    });
    return handler(input);
  });
  return { fetch, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ME = {
  id: '6f1f3c4e-1111-4a2b-9c3d-000000000001',
  email: 'marc@hotelia.example',
  displayName: 'Marc',
  role: 'gm',
  hotelId: null,
  hotels: [],
};

function auth(initial?: string): AuthHandlers & { token: string | undefined; refreshes: number } {
  const state = {
    token: initial,
    refreshes: 0,
    getAccessToken: () => state.token,
    refresh: vi.fn(async () => {
      state.refreshes += 1;
      state.token = `fresh-${state.refreshes}`;
      return state.token;
    }),
    onSessionExpired: vi.fn(),
  };
  return state;
}

describe('createApiClient', () => {
  it('sends the access token as a bearer header', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, ME));
    const handlers = auth('token-1');
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const { data } = await api.GET('/me');
    expect(data?.displayName).toBe('Marc');
    expect(calls[0]?.authorization).toBe('Bearer token-1');
  });

  it('on 401, refreshes once and replays the request with the new token', async () => {
    const { fetch, calls } = fakeFetch((req) =>
      req.headers.get('authorization') === 'Bearer fresh-1' ? json(200, ME) : json(401, {}),
    );
    const handlers = auth('expired');
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const { data, response } = await api.GET('/me');
    expect(response.status).toBe(200);
    expect(data?.email).toBe('marc@hotelia.example');
    expect(handlers.refresh).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.authorization)).toEqual(['Bearer expired', 'Bearer fresh-1']);
  });

  it('replays a request body after the refresh', async () => {
    // A future authenticated POST route, on a test-only OpenAPI type.
    interface TestPaths {
      '/items': {
        post: {
          requestBody: { content: { 'application/json': { name: string } } };
          responses: { 201: { content: { 'application/json': { name: string } } } };
        };
      };
    }
    const { fetch, calls } = fakeFetch(async (req) =>
      req.headers.get('authorization') === 'Bearer fresh-1'
        ? json(201, await req.json())
        : json(401, {}),
    );
    const client = createClient<TestPaths>({ baseUrl: 'http://api.test', fetch });
    client.use(authMiddleware(auth('expired'), fetch));
    const { data } = await client.POST('/items', { body: { name: 'towels' } });
    expect(data).toEqual({ name: 'towels' });
    expect(calls.map((c) => c.body)).toEqual(['{"name":"towels"}', '{"name":"towels"}']);
  });

  it('concurrent 401s share a single refresh', async () => {
    const { fetch } = fakeFetch((req) =>
      req.headers.get('authorization') === 'Bearer fresh-1' ? json(200, ME) : json(401, {}),
    );
    const handlers = auth('expired');
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const results = await Promise.all([api.GET('/me'), api.GET('/me'), api.GET('/hotels')]);
    expect(results.map((r) => r.response.status)).toEqual([200, 200, 200]);
    expect(handlers.refresh).toHaveBeenCalledTimes(1);
  });

  it('never refreshes for /auth/* (a failed login is just a 401)', async () => {
    const { fetch } = fakeFetch(() => json(401, { statusCode: 401, message: 'Invalid' }));
    const handlers = auth();
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const { error, response } = await api.POST('/auth/login', {
      body: { email: 'x@y.example', password: 'nope' },
    });
    expect(response.status).toBe(401);
    expect(error).toMatchObject({ message: 'Invalid' });
    expect(handlers.refresh).not.toHaveBeenCalled();
  });

  it('when the refresh fails, returns the 401 and reports the expired session', async () => {
    const { fetch, calls } = fakeFetch(() => json(401, {}));
    const handlers = { ...auth('expired'), refresh: vi.fn(async () => undefined) };
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const { response } = await api.GET('/me');
    expect(response.status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(handlers.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('a transient refresh failure (thrown) keeps the session: 401 returned, no sign-out', async () => {
    const { fetch, calls } = fakeFetch(() => json(401, {}));
    const handlers = {
      ...auth('expired'),
      refresh: vi.fn(async () => {
        throw new Error('429 or network error');
      }),
    };
    const api = createApiClient({ baseUrl: 'http://api.test', auth: handlers, fetch });
    const { response } = await api.GET('/me');
    expect(response.status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(handlers.onSessionExpired).not.toHaveBeenCalled();
  });

  it('works without auth handlers (public calls)', async () => {
    const { fetch, calls } = fakeFetch(() => json(200, { status: 'ok', database: 'up' }));
    const api = createApiClient({ baseUrl: 'http://api.test', fetch });
    const { data } = await api.GET('/health');
    expect(data).toEqual({ status: 'ok', database: 'up' });
    expect(calls[0]?.authorization).toBeNull();
  });
});
