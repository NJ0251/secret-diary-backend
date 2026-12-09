import type { QueryInterface, Sequelize } from "sequelize";
import { SequelizeStorage, Umzug } from "umzug";

import * as createUsers from "./migrations/20261209000001-create-users.js";
import * as createDiaries from "./migrations/20261209000002-create-diaries.js";

/**
 * Migrations are listed explicitly (not globbed) so the same list works for
 * .ts under tsx/vitest and compiled .js under dist/. Order matters: append only.
 */
const migrations = [createUsers, createDiaries];

export function createMigrator(sequelize: Sequelize): Umzug<QueryInterface> {
  return new Umzug({
    migrations: migrations.map(({ name, up, down }) => ({ name, up, down })),
    context: sequelize.getQueryInterface(),
    // Applied migration names are recorded here. Named explicitly so the table
    // is the same whatever `define` options the Sequelize instance has.
    storage: new SequelizeStorage({ sequelize, tableName: "sequelize_meta" }),
    logger: undefined
  });
}
