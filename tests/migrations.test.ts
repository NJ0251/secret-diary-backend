import { afterAll, describe, expect, it } from "vitest";

import { createMigrator } from "../src/db/migrator.js";
import { createSequelize } from "../src/db/sequelize.js";
import { migrationsTestDatabaseUrl } from "./support/global-setup.js";

// Runs against its own throwaway database so migrating down cannot disturb
// the other test files, which share the main *_test database.
const sequelize = createSequelize(
  migrationsTestDatabaseUrl(process.env.DATABASE_URL as string)
);
const migrator = createMigrator(sequelize);

async function tableNames(): Promise<string[]> {
  const tables = await sequelize.getQueryInterface().showAllTables();
  return tables.filter((name) => name !== "sequelize_meta").sort();
}

afterAll(async () => {
  await sequelize.close();
});

describe("migrations", () => {
  it("are reversible: down to zero, up to latest, down again", async () => {
    await migrator.down({ to: 0 });
    expect(await tableNames()).toEqual([]);
    expect(await migrator.executed()).toEqual([]);

    await migrator.up();
    expect(await tableNames()).toEqual(["diaries", "users"]);
    expect(await migrator.pending()).toEqual([]);

    // Revert one step: only the diaries table goes.
    await migrator.down();
    expect(await tableNames()).toEqual(["users"]);

    await migrator.down({ to: 0 });
    expect(await tableNames()).toEqual([]);
  });

  it("create the expected columns and constraints", async () => {
    await migrator.up();
    const queryInterface = sequelize.getQueryInterface();

    const users = await queryInterface.describeTable("users");
    expect(Object.keys(users).sort()).toEqual([
      "created_at",
      "email",
      "id",
      "password_hash",
      "updated_at"
    ]);

    const diaries = await queryInterface.describeTable("diaries");
    expect(Object.keys(diaries).sort()).toEqual([
      "content",
      "created_at",
      "id",
      "title",
      "updated_at",
      "user_id"
    ]);
    expect(diaries.user_id?.allowNull).toBe(false);

    const [constraints] = await sequelize.query(
      "SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'diaries'::regclass AND contype = 'f'"
    );
    // confdeltype 'c' = ON DELETE CASCADE
    expect(constraints).toEqual([expect.objectContaining({ confdeltype: "c" })]);

    const [indexes] = await sequelize.query(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'users' AND indexname = 'users_email_unique'"
    );
    expect(indexes).toHaveLength(1);
  });
});
