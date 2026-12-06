import { defineConfig } from "vitest/config";
import path from "node:path";

// Program tests: run against scripts/localnet.sh (real pm-AMM cloned from devnet).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: {
    include: ["tests/program/**/*.test.ts"],
    testTimeout: 900_000,
    hookTimeout: 900_000,
    fileParallelism: false,
    server: { deps: { inline: ["@pm-amm/sdk"] } },
  },
});
