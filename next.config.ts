import type { NextConfig } from "next";
import { isLocalReleaseTest, releaseTestRequested } from './lib/firebase/releaseTest';

if (releaseTestRequested && !isLocalReleaseTest()) {
  throw new Error('The release test build requires the local demo Firebase emulators.');
}

const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'off'
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload'
  },
  {
    key: 'X-XSS-Protection',
    value: '0'
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY'
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff'
  },
  {
    key: 'Referrer-Policy',
    value: 'no-referrer'
  },
  {
    key: 'Content-Security-Policy',
    value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'"
  },
  {
    key: 'Permissions-Policy',
    value: 'geolocation=(), microphone=(), camera=(self), usb=(), browsing-topics=()'
  }
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(releaseTestRequested ? {
    distDir: '.next-release-test',
    typescript: { tsconfigPath: 'tsconfig.release-test.json' },
  } : {}),
  // Vercel disables CommonJS require() of ES modules by default. Bundle the auth SDK
  // so jwks-rsa can load its ESM jose dependency without that runtime feature.
  transpilePackages: ['firebase-admin', 'jwks-rsa', 'jose'],
  serverExternalPackages: ['pdf-parse', '@napi-rs/canvas', 'tesseract.js'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.pravatar.cc',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      ...['/api/:path*', '/share/:path*'].map(source => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      })),
    ];
  },
};

export default nextConfig;
