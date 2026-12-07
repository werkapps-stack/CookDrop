import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'
import { withSentryConfig } from '@sentry/nextjs/config'

const isProd = process.env.NODE_ENV === 'production'
// HTTPS-only directives; skipped for http://localhost (E2E), where WebKit would break on them.
const isHttps = process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ?? false
// Public bucket base URL (S3). Images are allowed only from here.
const assets = new URL(process.env.NEXT_PUBLIC_ASSETS_URL ?? 'http://127.0.0.1:8333/cookdrop-public')

/**
 * Security headers live here only (DECISIONS D9). No nonces: they would force every
 * page to render dynamically and break static storefronts (DECISIONS D12).
 * Each milestone adds only the origins it needs.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"} https://eu-assets.i.posthog.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${assets.origin}`,
  "font-src 'self'",
  "connect-src 'self' https://eu.i.posthog.com https://eu-assets.i.posthog.com https://*.ingest.de.sentry.io",
  "worker-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  // Server actions redirect to Stripe-hosted onboarding and the Express Dashboard (D14).
  "form-action 'self' https://connect.stripe.com",
  ...(isHttps ? ['upgrade-insecure-requests'] : []),
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(isHttps ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }] : []),
  // Let nginx stream Suspense boundaries instead of buffering the whole response.
  { key: 'X-Accel-Buffering', value: 'no' },
]

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    remotePatterns: [new URL(`${assets.href.replace(/\/$/, '')}/**`)],
    qualities: [75],
    // Local SeaweedFS in development and E2E runs on 127.0.0.1; production storage is public.
    dangerouslyAllowLocalIP: ['127.0.0.1', 'localhost'].includes(assets.hostname),
  },
  experimental: {
    // Photo uploads (10 MB, spec); nginx allows 12 MB.
    serverActions: { bodySizeLimit: '10mb' },
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async rewrites() {
    // Public creator URLs use "@", which can't be a folder name in the App Router.
    return [
      { source: '/@:handle', destination: '/c/:handle' },
      { source: '/@:handle/:path*', destination: '/c/:handle/:path*' },
    ]
  },
}

export default withSentryConfig(createNextIntlPlugin()(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sentryUrl: 'https://de.sentry.io',
  silent: !process.env.CI,
  widenClientFileUpload: true,
})
