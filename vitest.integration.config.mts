import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Integration tests talk to the local Supabase database (`npm run db:start` first).
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
