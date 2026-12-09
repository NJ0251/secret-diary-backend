import { Sequelize } from "sequelize";

import { env } from "../config/env.js";

export function createSequelize(databaseUrl: string): Sequelize {
  return new Sequelize(databaseUrl, {
    dialect: "postgres",

    // Sequelize logs every SQL statement (with values) by default. That would
    // put password hashes and diary content in the logs, so it stays off.
    logging: false,

    pool: {
      max: env.DB_POOL_MAX,
      min: 0,
      acquire: 10_000,
      idle: 10_000
    },

    dialectOptions: env.DB_SSL
      ? { ssl: { require: true, rejectUnauthorized: true } }
      : {},

    define: {
      underscored: true
    }
  });
}

export const sequelize = createSequelize(env.DATABASE_URL);

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    await sequelize.authenticate();
    return true;
  } catch {
    return false;
  }
}
