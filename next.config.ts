import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Do not auto-generate AGENTS.md (AI-agent instructions) in this repository.
  agentRules: false,
  // Hide the floating "N" developer badge in `npm run dev` (owner request). Production never shows it.
  devIndicators: false,
  experimental: {
    agentUpgrade: false,
  },
  // Secret links (calendar feed, invites) carry their token in the path: keep them out of
  // the request log (rules.md §3: never log tokens).
  logging: {
    incomingRequests: { ignore: [/\/api\/calendar\//, /\/join\//] },
  },
  // cacheComponents / partialPrefetching (template defaults) are off: nearly every SYNCORA
  // page is per-user and reads auth cookies, so pages render dynamically per request.
  async headers() {
    return [
      {
        // 10.2 security headers on everything (the page CSP with its nonce is set in
        // src/proxy.ts). HSTS only in production: localhost is plain http.
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
            : []),
        ],
      },
      {
        // The service worker is always re-checked, so a fix reaches every device quickly.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
