import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("x-request-id", () => {
  it("generates a UUID v4 when the client does not send one", async () => {
    const response = await request(app).get("/health/live");

    expect(response.headers["x-request-id"]).toMatch(UUID_PATTERN);
  });

  it("generates a different id for each request", async () => {
    const first = await request(app).get("/health/live");
    const second = await request(app).get("/health/live");

    expect(first.headers["x-request-id"]).not.toBe(second.headers["x-request-id"]);
  });

  it("echoes a client-supplied id", async () => {
    const response = await request(app)
      .get("/health/live")
      .set("x-request-id", "client-trace-123");

    expect(response.headers["x-request-id"]).toBe("client-trace-123");
  });

  it("trims surrounding whitespace from a client-supplied id", async () => {
    const response = await request(app)
      .get("/health/live")
      .set("x-request-id", "  padded-id  ");

    expect(response.headers["x-request-id"]).toBe("padded-id");
  });

  it("generates a new id when the supplied header is blank", async () => {
    const response = await request(app).get("/health/live").set("x-request-id", "   ");

    expect(response.headers["x-request-id"]).toMatch(UUID_PATTERN);
  });

  it("uses the same id in the response header and the error body", async () => {
    const response = await request(app)
      .get("/does-not-exist")
      .set("x-request-id", "correlate-me");

    expect(response.headers["x-request-id"]).toBe("correlate-me");
    expect(response.body.requestId).toBe("correlate-me");
  });
});
