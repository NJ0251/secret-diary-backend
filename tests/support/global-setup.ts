import { Sequelize } from "sequelize";

import { createMigrator } from "../../src/db/migrator.js";

/** Database used only by tests/migrations.test.ts (it migrates down and up). */
export function migrationsTestDatabaseUrl(testDatabaseUrl: string): string {
  const url = new URL(testDatabaseUrl);
  url.pathname = `${url.pathname.replace(/_test$/, "")}_migrations_test`;
  return url.toString();
}

function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

async function ensureDatabaseExists(url: string): Promise<void> {
  const name = databaseName(url);
  const maintenanceUrl = new URL(url);
  maintenanceUrl.pathname = "/postgres";

  const admin = new Sequelize(maintenanceUrl.toString(), { logging: false });
  try {
    const [rows] = await admin.query("SELECT 1 FROM pg_database WHERE datname = :name", {
      replacements: { name }
    });
    if (rows.length === 0) {
      // Identifier comes from our own config and is validated to end in "_test".
      await admin.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.close();
  }
}

export default async function setup(): Promise<void> {
  const testUrl = process.env.TEST_DATABASE_URL;

  if (!testUrl || !databaseName(testUrl).endsWith("_test")) {
    throw new Error(
      "Refusing to run tests: TEST_DATABASE_URL must point at a *_test database."
    );
  }

  try {
    await ensureDatabaseExists(testUrl);
    await ensureDatabaseExists(migrationsTestDatabaseUrl(testUrl));
  } catch (error) {
    throw new Error(
      "Cannot reach the test PostgreSQL server. Start it with `docker compose up -d postgres` " +
        `(${(error as Error).name}).`,
      { cause: error }
    );
  }

  const sequelize = new Sequelize(testUrl, { logging: false });
  try {
    await createMigrator(sequelize).up();
  } finally {
    await sequelize.close();
  }
}
