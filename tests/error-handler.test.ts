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

/**
 * Known bugs (see PROJECT_ANALYSIS.md §8, S6): errorHandler ignores the status of
 * body-parser errors and always responds 500. These tests describe the correct
 * behaviour and are marked `it.fails` so the suite stays green until the bug is
 * fixed — at which point Vitest will flag them and `.fails` should be removed.
 */
describe("errorHandler — known bugs", () => {
  it.fails("responds 400 to malformed JSON (currently 500)", async () => {
    const response = await request(app)
      .post("/health/live")
      .set("content-type", "application/json")
      .send("{bad json");

    expect(response.status).toBe(400);
  });

  it.fails("responds 413 to a body over the 100kb limit (currently 500)", async () => {
    const response = await request(app)
      .post("/health/live")
      .set("content-type", "application/json")
      .send(JSON.stringify({ data: "a".repeat(200_000) }));

    expect(response.status).toBe(413);
  });
});
