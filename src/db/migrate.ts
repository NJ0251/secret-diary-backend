/**
 * Migration CLI.
 *   up      apply all pending migrations
 *   down    revert the most recent migration (one step only)
 *   status  list executed and pending migrations
 */
import { logger } from "../config/logger.js";
import { createMigrator } from "./migrator.js";
import { sequelize } from "./sequelize.js";

const command = process.argv[2] ?? "status";
const migrator = createMigrator(sequelize);

async function run(): Promise<void> {
  switch (command) {
    case "up": {
      const applied = await migrator.up();
      logger.info({ migrations: applied.map((m) => m.name) }, "Migrations applied");
      break;
    }
    case "down": {
      const reverted = await migrator.down();
      logger.info({ migrations: reverted.map((m) => m.name) }, "Migration reverted");
      break;
    }
    case "status": {
      const executed = await migrator.executed();
      const pending = await migrator.pending();
      logger.info(
        { executed: executed.map((m) => m.name), pending: pending.map((m) => m.name) },
        "Migration status"
      );
      break;
    }
    default:
      throw new Error(`Unknown command "${command}". Use up, down or status.`);
  }
}

try {
  await run();
  await sequelize.close();
} catch (error) {
  logger.error({ err: error }, "Migration command failed");
  await sequelize.close();
  process.exitCode = 1;
}
