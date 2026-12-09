import { app } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { sequelize } from "./db/sequelize.js";

// Fail fast: refuse to start if the database is unreachable or misconfigured.
// Migrations are a separate step (`npm run db:migrate`); the app never calls
// sequelize.sync().
try {
  await sequelize.authenticate();
} catch (error) {
  logger.fatal({ errorName: (error as Error).name }, "Cannot connect to the database");
  process.exit(1);
}

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV
    },
    "Secret Diary API started"
  );
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, "Shutdown signal received");

  setTimeout(() => {
    logger.error("Forced shutdown after timeout");
    process.exit(1);
  }, 10_000).unref();

  // 1. Stop accepting connections and let in-flight requests finish.
  server.close((error) => {
    if (error) {
      logger.error({ error }, "Failed to close HTTP server");
      process.exit(1);
    }

    logger.info("HTTP server closed");

    // 2. Only then release the database pool.
    sequelize
      .close()
      .then(() => {
        logger.info("Database pool closed");
        process.exit(0);
      })
      .catch(() => {
        logger.error("Failed to close database pool");
        process.exit(1);
      });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
