import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";

describe("GET /health/live", () => {
  it("returns 200 with the liveness payload", async () => {
    const response = await request(app).get("/health/live");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "alive",
        service: "secret-diary-api",
        timestamp: expect.any(String)
      }
    });
  });

  it("returns a valid ISO-8601 timestamp", async () => {
    const response = await request(app).get("/health/live");
    const { timestamp } = response.body.data as { timestamp: string };

    expect(new Date(timestamp).toISOString()).toBe(timestamp);
  });
});

describe("GET /health/ready", () => {
  it("returns 200 with the readiness payload", async () => {
    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "ready",
        checks: {
          application: "up"
        },
        timestamp: expect.any(String)
      }
    });
  });
});
