import { createApiClient, type ApiSchema } from '@hotelia/api-client';

export type AuthResponse = ApiSchema<'AuthResponse'>;

/**
 * Browser session. The access token lives in memory only (never in localStorage); the refresh
 * token is an httpOnly cookie the page cannot read, scoped to /api/auth and sent by the browser.
 * A page reload restores the session through POST /api/auth/refresh.
 */
let accessToken: string | undefined;
const expiredListeners = new Set<() => void>();

/** Same origin, through the Next.js /api/* rewrite (absolute: Request needs a full URL). */
const baseUrl = typeof window === 'undefined' ? '/api' : `${window.location.origin}/api`;

/** Bare client for /auth/* (no auth middleware, so no refresh loop). */
const authApi = createApiClient({ baseUrl });

export function getAccessToken(): string | undefined {
  return accessToken;
}

export function setSession(auth: AuthResponse | undefined): void {
  accessToken = auth?.accessToken;
}

/** The API could not answer the refresh (429, 5xx, network): the session may still be valid. */
export class SessionUnavailableError extends Error {
  override name = 'SessionUnavailableError';
}

let inFlightRefresh: Promise<AuthResponse | undefined> | undefined;

/**
 * One refresh at a time: concurrent callers (React strict mode, several 401s) share it, since
 * the API rotates the cookie. Resolves undefined only when the session is over (401); a 409
 * (another tab of this browser refreshed a moment ago and now holds the new cookie) is retried
 * once; anything else rejects with SessionUnavailableError and keeps the session.
 */
export function refreshSession(): Promise<AuthResponse | undefined> {
  inFlightRefresh ??= requestRefresh().finally(() => {
    inFlightRefresh = undefined;
  });
  return inFlightRefresh;
}

const CONFLICT_RETRY_MS = 300;

async function requestRefresh(): Promise<AuthResponse | undefined> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let result;
    try {
      result = await authApi.POST('/auth/refresh', { body: { client: 'web' } });
    } catch (error) {
      throw new SessionUnavailableError('API unreachable', { cause: error });
    }
    const { data, response } = result;
    if (data) {
      setSession(data);
      return data;
    }
    if (response.status === 401 || response.status === 400) {
      setSession(undefined);
      return undefined;
    }
    if (response.status === 409 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, CONFLICT_RETRY_MS));
      continue;
    }
    throw new SessionUnavailableError(`Refresh failed with status ${response.status}`);
  }
  throw new SessionUnavailableError('Refresh still conflicting after a retry');
}

export function onSessionExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

/** The client every page uses: typed, with the token attached and refreshed on 401. */
export const api = createApiClient({
  baseUrl,
  auth: {
    getAccessToken,
    refresh: async () => (await refreshSession())?.accessToken,
    onSessionExpired: () => {
      setSession(undefined);
      for (const listener of expiredListeners) listener();
    },
  },
});

export { authApi };
