import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    globalSetup: ["test/temp-dir.ts"],
    // Each database test file starts its own Postgres; side by side with DuckDB they slow a busy machine past limits.
    fileParallelism: false,
  },
});
