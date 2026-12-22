import { readFileSync } from "node:fs";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://all-in-one-converter.devprithwiraj.in";

// The viewer files are copied to public/pdfjs/<version> by scripts/copy-pdfjs.mjs.
const PDFJS_VERSION = JSON.parse(
  readFileSync(new URL("./node_modules/pdfjs-dist/package.json", import.meta.url), "utf8"),
).version;

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { PDFJS_VERSION },
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // Pin the project root: Next otherwise guesses it from lockfiles in parent
  // folders, which moves server.js away from where the start command expects it.
  // Vercel sets its own root.
  ...(process.env.VERCEL ? {} : { outputFileTracingRoot: import.meta.dirname }),
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        // The version is in the path, so browsers can keep these for good.
        source: "/pdfjs/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // The same site also answers on Render's own address. It stays reachable as
      // a fallback, but only the main domain should show up in search results.
      ...(new URL(SITE_URL).hostname.endsWith(".onrender.com")
        ? []
        : [
            {
              source: "/(.*)",
              has: [{ type: "host", value: ".*\\.onrender\\.com" }],
              headers: [{ key: "X-Robots-Tag", value: "noindex" }],
            },
          ]),
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  async rewrites() {
    // Proxy API calls through Next so the browser talks same-origin in dev.
    return [
      {
        source: "/api/backend/:path*",
        destination: `${API_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
