import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import path from 'node:path';

// Single .env at the repository root (CLAUDE.md): load it explicitly. Next.js scripts run from
// apps/web, so the root is two levels up.
loadEnvConfig(path.resolve(process.cwd(), '../..'));

/** Where the Next.js server forwards /api/*: the NestJS API (server-side only). */
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // Workspace packages are consumed as TypeScript sources.
  transpilePackages: ['@hotelia/api-client', '@hotelia/shared'],
  poweredByHeader: false,
  async rewrites() {
    // Same origin for the browser: the refresh cookie stays first-party (Safari, installed PWA)
    // and no CORS is needed. The API sees the client IP through X-Forwarded-For.
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }];
  },
};

export default nextConfig;
