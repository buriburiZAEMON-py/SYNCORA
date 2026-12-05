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
