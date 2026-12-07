import { Router } from "express";

export const healthRouter = Router();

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

healthRouter.get("/ready", (request, response) => {
  return response.status(200).json({
    success: true,
    data: {
      status: "ready",
      checks: {
        application: "up"
      },
      timestamp: new Date().toISOString()
    }
  });
});
