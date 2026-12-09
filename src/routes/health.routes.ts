import { Router } from "express";

import { isDatabaseReachable } from "../db/sequelize.js";

export const healthRouter = Router();

// Liveness: the process is up. Never touches the database, so a database
// outage does not make an orchestrator restart healthy API containers.
healthRouter.get("/live", (request, response) => {
  return response.status(200).json({
    success: true,
    data: {
      status: "alive",
      service: "secret-diary-api",
      timestamp: new Date().toISOString()
    }
  });
});

// Readiness: the API can serve real traffic, which needs the database.
healthRouter.get("/ready", async (request, response) => {
  const databaseUp = await isDatabaseReachable();

  return response.status(databaseUp ? 200 : 503).json({
    success: databaseUp,
    data: {
      status: databaseUp ? "ready" : "not_ready",
      checks: {
        application: "up",
        database: databaseUp ? "up" : "down"
      },
      timestamp: new Date().toISOString()
    }
  });
});
