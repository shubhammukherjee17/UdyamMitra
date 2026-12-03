import type { NextConfig } from "next";

const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on'
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload'
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block'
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
    value: 'origin-when-cross-origin'
  }
];

const nextConfig: NextConfig = {
  ...(process.env.NEXT_PUBLIC_RELEASE_TEST === '1' ? {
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
    ];
  },
};

export default nextConfig;
