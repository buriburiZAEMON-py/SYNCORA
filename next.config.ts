import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Do not auto-generate AGENTS.md (AI-agent instructions) in this repository.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  // cacheComponents / partialPrefetching (template defaults) are off: nearly every SYNCORA
  // page is per-user and reads auth cookies, so pages render dynamically per request.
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
