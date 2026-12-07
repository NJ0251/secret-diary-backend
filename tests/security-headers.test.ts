import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";

describe("security headers", () => {
  it("does not expose the x-powered-by header", async () => {
    const response = await request(app).get("/health/live");

    expect(response.headers).not.toHaveProperty("x-powered-by");
  });

  it("sets helmet's default security headers", async () => {
    const response = await request(app).get("/health/live");

    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["strict-transport-security"]).toBeDefined();
  });

  it("applies security headers to error responses too", async () => {
    const response = await request(app).get("/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers).not.toHaveProperty("x-powered-by");
  });
});
