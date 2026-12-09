import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { app } from "../src/app.js";
import { sequelize } from "../src/db/sequelize.js";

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
  it("returns 200 with the readiness payload when the database is up", async () => {
    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "ready",
        checks: {
          application: "up",
          database: "up"
        },
        timestamp: expect.any(String)
      }
    });
  });

  it("returns 503 when the database is unreachable", async () => {
    const spy = vi
      .spyOn(sequelize, "authenticate")
      .mockRejectedValueOnce(new Error("connection refused"));

    const response = await request(app).get("/health/ready");
    spy.mockRestore();

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      success: false,
      data: {
        status: "not_ready",
        checks: {
          application: "up",
          database: "down"
        },
        timestamp: expect.any(String)
      }
    });
    expect(response.text).not.toContain("connection refused");
  });

  it("does not depend on the database for liveness", async () => {
    const spy = vi.spyOn(sequelize, "authenticate").mockRejectedValue(new Error("down"));

    const response = await request(app).get("/health/live");
    spy.mockRestore();

    expect(response.status).toBe(200);
    expect(spy).not.toHaveBeenCalled();
  });
});
