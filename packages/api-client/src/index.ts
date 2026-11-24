import createClient, { type Client, type Middleware } from 'openapi-fetch';
import type { components, paths } from './generated/schema.js';

export type { components, paths };

/** A named schema of the API contract, e.g. `ApiSchema<'AuthResponse'>`. */
export type ApiSchema<Name extends keyof components['schemas']> = components['schemas'][Name];

export type ApiClient = Client<paths>;

/**
 * How the app holds its session. The web keeps the access token in memory and refreshes
 * through the httpOnly cookie; the mobile app keeps both tokens in expo-secure-store.
 */
export interface AuthHandlers {
  getAccessToken: () => string | undefined;
  /**
   * Gets a new access token (rotating the refresh token). Resolves undefined only when the
   * session is over (401); throws on a transient failure (429, 5xx, network), which keeps the
   * session and just returns the original 401 to the caller.
   */
  refresh: () => Promise<string | undefined>;
  /** Called once when a refresh fails: the app signs the user out. */
  onSessionExpired?: () => void;
}

export interface ApiClientOptions {
  /** `/api` on the web (Next.js rewrite, same origin), the API URL on mobile. */
  baseUrl: string;
  auth?: AuthHandlers;
  fetch?: (input: Request) => Promise<Response>;
}

/**
 * The single way the web and mobile apps call the API (no hand-written fetch): typed from the
 * OpenAPI document, with the access token attached and a transparent refresh on 401.
 */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const client = createClient<paths>({
    baseUrl: options.baseUrl,
    // Same-origin cookie (web refresh token) is sent; nothing is sent cross-site.
    credentials: 'same-origin',
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  if (options.auth)
    client.use(authMiddleware(options.auth, options.fetch ?? ((input) => globalThis.fetch(input))));
  return client;
}

/** Exported for tests and for clients built on other OpenAPI documents. */
export function authMiddleware(
  auth: AuthHandlers,
  fetchImpl: (input: Request) => Promise<Response>,
): Middleware {
  // Pristine copies, to replay a request (body included) after a refresh.
  const originals = new Map<string, Request>();
  let inFlightRefresh: Promise<string | undefined> | undefined;

  const refreshOnce = (): Promise<string | undefined> => {
    inFlightRefresh ??= auth.refresh().finally(() => {
      inFlightRefresh = undefined;
    });
    return inFlightRefresh;
  };

  return {
    onRequest({ request, id }) {
      const token = auth.getAccessToken();
      if (token) request.headers.set('Authorization', `Bearer ${token}`);
      if (!isAuthRoute(request)) originals.set(id, request.clone());
      return request;
    },
    async onResponse({ request, response, id }) {
      const original = originals.get(id);
      originals.delete(id);
      if (response.status !== 401 || !original || isAuthRoute(request)) return response;

      let token: string | undefined;
      try {
        token = await refreshOnce();
      } catch {
        return response;
      }
      if (!token) {
        auth.onSessionExpired?.();
        return response;
      }
      original.headers.set('Authorization', `Bearer ${token}`);
      return fetchImpl(original);
    },
    onError({ id }) {
      originals.delete(id);
    },
  };
}

/** Login, refresh and logout answer 401 for bad credentials: never refresh-and-retry them. */
function isAuthRoute(request: Request): boolean {
  return /\/auth\/(login|refresh|logout)$/.test(new URL(request.url).pathname);
}
