import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],

    // Keep request/error logs out of test output. ("silent" is not an allowed
    // LOG_LEVEL in src/config/env.ts, so "fatal" is the quietest valid level.)
    env: {
      LOG_LEVEL: "fatal"
    },

    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.ts"],
      // Process entrypoint (listen + signal handlers); the app itself is tested via app.ts.
      exclude: ["src/server.ts"],
      // Enforced in CI (npm run test:coverage fails if any metric drops below).
      thresholds: {
        statements: 90,
        lines: 90,
        functions: 90,
        branches: 70
      }
    }
  }
});
