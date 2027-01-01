import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';
import { mediaHostname } from '@repo/core/media/url';
import { securityHeaders } from '@repo/core/http/security-headers';

/** Null when Supabase is not configured — then no remote host is allowed. */
const mediaHost = mediaHostname();

const nextConfig: NextConfig = {
  /**
   * A second `next dev` on another port still writes to the same .next as the
   * one already running, which clobbers its manifests and leaves the live app
   * serving 404s for its own CSS. Throwaway servers set NEXT_DIST_DIR so they
   * build somewhere else entirely and never touch the running one.
   */
  distDir: process.env.NEXT_DIST_DIR || '.next',
  /** ADR 0151: the website signs in against its own Supabase project (packages/auth/src/project.ts). */
  env: { NEXT_PUBLIC_AUTH_REALM: 'web' },
  /** No `X-Powered-By: Next.js`: it only tells a scanner what to try (ZAP, PLATFORM-PLAN 4.7). */
  poweredByHeader: false,
  /** Clickjacking, sniffing, referrer, HSTS and a report-only CSP on every response (packages/core/src/http/security-headers.ts). */
  /** ADR 0117: the short addresses the platforms' app reviews (and people) expect. */
  async redirects() {
    return [
      { source: '/privacy', destination: '/privacy-policy', permanent: true },
      { source: '/terms', destination: '/terms-of-service', permanent: true },
    ];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders('web') }];
  },
  /**
   * @repo/ai is here so the chat route can import it, which also means a stray
   * *value* import in a client component would pull the Anthropic SDK and the
   * database driver into the browser bundle. The client may only touch
   * @repo/ai/chat-events, which imports neither, and only with `import type`.
   */
  transpilePackages: ['@repo/ui', '@repo/core', '@repo/db', '@repo/config', '@repo/ai', '@repo/auth'],
  /**
   * The Postgres parser behind open questions (ADR 0042 L1) is WebAssembly that reads its .wasm
   * from beside itself at run time — bundling would lose the file, so it stays a plain require,
   * and the file is traced into every server function explicitly.
   */
  serverExternalPackages: ['libpg-query'],
  outputFileTracingIncludes: { '/**': ['../../node_modules/.pnpm/libpg-query@*/node_modules/libpg-query/wasm/*'] },
  /**
   * The one remote host next/image may fetch from.
   *
   * next/image refuses any host that is not allow-listed, so this and
   * `mediaUrl()` in packages/core/src/media have to agree about where images
   * live. Both read NEXT_PUBLIC_SUPABASE_URL rather than naming a hostname,
   * which is what stops them drifting the day the project moves — a hostname
   * typed in here would be right until then and silently wrong after.
   *
   * The path is narrowed to the public object route. A bare host allow-list
   * would let any URL on the Supabase domain through the image optimiser,
   * including the auth and REST endpoints, which is a needlessly wide door to
   * leave open for the sake of one folder of photos.
   */
  images: {
    remotePatterns: mediaHost
      ? [
          {
            protocol: 'https' as const,
            hostname: mediaHost,
            pathname: '/storage/v1/object/public/**',
          },
        ]
      : [],
  },
  /**
   * How long a visited page stays usable in the client router cache.
   *
   * 30 seconds, and the number is derived rather than chosen: it is the TTL of
   * cachedSearch in lib/cached.ts. The invariant is
   *
   *     router cache window <= Data Cache TTL of the data on that page
   *
   * which makes a router-cache hit provably no staler than a fresh server
   * render would have been. The client cache can no longer be the reason
   * somebody sees something out of date; only the data cache can, and that is
   * a window every visitor already lives with.
   *
   * This was 120s once and that was wrong: an agent published a listing, went
   * to check the public site, and the same search URL replayed the old answer
   * for two minutes. The fix at the time was 0, which closed the hole by
   * refetching the entire page on every Back — and browse → open → back → open
   * is the single most repeated act on a property portal, so every visitor paid
   * for one agent's confusion. The hole itself belongs to the data cache, and
   * revalidateTag closes it within a second of a publish for everyone.
   */
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
  },
};

/**
 * ADR 0082. Readable stack traces need SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT at build time; without them the build is
 * unchanged apart from the SDK. The maps are uploaded and then deleted, so they are never served.
 */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
  bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true, excludeReplayIframe: true, excludeReplayShadowDom: true, excludeReplayWorker: true },
});
