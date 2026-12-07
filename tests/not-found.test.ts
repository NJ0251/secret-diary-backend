import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";

describe("unknown routes", () => {
  it("returns 404 with the ROUTE_NOT_FOUND error envelope for GET", async () => {
    const response = await request(app).get("/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "ROUTE_NOT_FOUND",
        message: "Route GET /does-not-exist was not found."
      },
      requestId: expect.any(String)
    });
  });

  it("includes the method and query string in the message for other verbs", async () => {
    const response = await request(app).post("/nope?x=1").send({});

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe("Route POST /nope?x=1 was not found.");
  });

  it("returns 404 for an unknown path under a known router", async () => {
    const response = await request(app).get("/health/unknown");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("ROUTE_NOT_FOUND");
  });
});
