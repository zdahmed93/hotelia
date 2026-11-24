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

let inFlightRefresh: Promise<AuthResponse | undefined> | undefined;

/**
 * One refresh at a time: concurrent callers (React strict mode, several 401s) share it, since
 * the API rotates the cookie and treats a second use of the old one as a duplicate.
 */
export function refreshSession(): Promise<AuthResponse | undefined> {
  inFlightRefresh ??= authApi
    .POST('/auth/refresh', { body: { client: 'web' } })
    .then(({ data }) => {
      setSession(data);
      return data;
    })
    .finally(() => {
      inFlightRefresh = undefined;
    });
  return inFlightRefresh;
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
