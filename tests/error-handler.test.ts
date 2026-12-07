import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../src/app.js";
import { errorHandler } from "../src/middlewares/error-handler.js";
import { requestId } from "../src/middlewares/request-id.js";

/**
 * The production app has no route that throws, so a minimal app wires the real
 * requestId + errorHandler middleware around routes that fail on purpose.
 */
function createFailingApp() {
  const testApp = express();

  testApp.use(requestId);

  testApp.get("/sync-error", () => {
    throw new Error("sensitive internal detail");
  });

  testApp.get("/async-error", async () => {
    await Promise.resolve();
    throw new Error("sensitive async detail");
  });

  testApp.use(errorHandler);

  return testApp;
}

describe("errorHandler", () => {
  const failingApp = createFailingApp();

  it("returns a generic 500 envelope for a synchronous error", async () => {
    const response = await request(failingApp)
      .get("/sync-error")
      .set("x-request-id", "err-1");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred."
      },
      requestId: "err-1"
    });
  });

  it("handles rejected async handlers (Express 5)", async () => {
    const response = await request(failingApp).get("/async-error");

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL_SERVER_ERROR");
  });

  it("does not leak the error message or stack trace", async () => {
    const response = await request(failingApp).get("/sync-error");

    expect(response.text).not.toContain("sensitive internal detail");
    // A leaked stack trace would reference this test file's path.
    expect(response.text).not.toContain("error-handler.test");
    expect(response.body.error).not.toHaveProperty("stack");
  });
});

describe("errorHandler — request body errors", () => {
  it("responds 400 INVALID_JSON to malformed JSON", async () => {
    const response = await request(app)
      .post("/health/live")
      .set("content-type", "application/json")
      .set("x-request-id", "bad-json-1")
      .send('{"secret": "diary entry", bad json');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON."
      },
      requestId: "bad-json-1"
    });
    // Neither the raw body nor parser internals may leak to the client.
    expect(response.text).not.toContain("diary entry");
    expect(response.text).not.toMatch(/Unexpected token|SyntaxError|at JSON\.parse/);
  });

  it("responds 413 PAYLOAD_TOO_LARGE to a body over the 100kb limit", async () => {
    const response = await request(app)
      .post("/health/live")
      .set("content-type", "application/json")
      .set("x-request-id", "too-large-1")
      .send(JSON.stringify({ data: "a".repeat(200_000) }));

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large."
      },
      requestId: "too-large-1"
    });
  });
});
