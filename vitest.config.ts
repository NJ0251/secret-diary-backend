import "dotenv/config";
import { defineConfig } from "vitest/config";

/**
 * Tests run against a real PostgreSQL database whose name must end in "_test".
 * TEST_DATABASE_URL wins; otherwise DATABASE_URL (from .env) is reused with
 * "_test" appended to the database name, so dev data is never touched.
 */
function resolveTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;

  const base = new URL(
    process.env.DATABASE_URL ??
      "postgres://secret_diary:secret_diary@localhost:5432/secret_diary"
  );
  base.pathname = `${base.pathname}_test`;
  return base.toString();
}

const testDatabaseUrl = resolveTestDatabaseUrl();
// Read by tests/support/global-setup.ts, which runs in this (main) process
// where `test.env` below is not applied.
process.env.TEST_DATABASE_URL = testDatabaseUrl;

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Creates the test databases (if missing) and applies migrations once.
    globalSetup: ["tests/support/global-setup.ts"],
    setupFiles: ["tests/support/close-db.ts"],
    // argon2 hashing is deliberately slow; give DB-backed tests some headroom.
    testTimeout: 15_000,

    // Keep request/error logs out of test output. ("silent" is not an allowed
    // LOG_LEVEL in src/config/env.ts, so "fatal" is the quietest valid level.)
    env: {
      LOG_LEVEL: "fatal",
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      DB_POOL_MAX: "5",
      // Test-only signing key; never used outside the test run.
      JWT_SECRET: "test-only-jwt-secret-0123456789-abcdefghijklmnop",
      JWT_EXPIRES_IN: "15m"
    },

    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.ts"],
      // Process entrypoints (listen + signal handlers, migration CLI); the code
      // they call is tested directly (app.ts, migrator.ts).
      exclude: ["src/server.ts", "src/db/migrate.ts"],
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
