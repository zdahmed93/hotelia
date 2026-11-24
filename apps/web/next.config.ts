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
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // No framing (clickjacking), no plugins, forms only to this site. A full script CSP
          // (nonces) comes with the deployment (phase 15).
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Camera and microphone stay available to this site (photos, interpreter, voice).
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(self), geolocation=(), payment=()',
          },
        ],
      },
    ];
  },
  async rewrites() {
    // Same origin for the browser: the refresh cookie stays first-party (Safari, installed PWA)
    // and no CORS is needed. Note: this rewrite forwards a browser-supplied X-Forwarded-For
    // unchanged, so the API ignores that header (API_TRUST_PROXY=none).
    return [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }];
  },
};

export default nextConfig;
