/**
 * Injection tokens. The API runs through esbuild (tsx, Vitest), which does not emit decorator
 * metadata: every constructor dependency is injected explicitly with @Inject(token or class).
 */
export const API_CONFIG = Symbol('API_CONFIG');
export const DATABASE = Symbol('DATABASE');
