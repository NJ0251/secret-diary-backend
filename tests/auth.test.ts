import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";

import { User } from "../src/models/user.model.js";
import { api, PASSWORD, registerUser, uniqueEmail } from "./support/api.js";

const JWT_PATTERN = /^[\w-]+\.[\w-]+\.[\w-]+$/;

describe("POST /api/auth/register", () => {
  it("creates a user and returns a public profile plus an access token", async () => {
    const email = uniqueEmail();
    const response = await api()
      .post("/api/auth/register")
      .send({ email, password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      data: {
        user: { id: expect.any(String), email, createdAt: expect.any(String) },
        accessToken: expect.stringMatching(JWT_PATTERN),
        tokenType: "Bearer",
        expiresIn: "15m"
      }
    });
    expect(response.text).not.toContain(PASSWORD);
    expect(response.text).not.toContain("passwordHash");
  });

  it("stores an argon2id hash, never the plain password", async () => {
    const { user } = await registerUser();
    const stored = await User.findByPk(user.id);

    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored?.passwordHash).not.toContain(PASSWORD);
  });

  it("normalises the email to trimmed lower case", async () => {
    const email = uniqueEmail();
    const response = await api()
      .post("/api/auth/register")
      .send({ email: `  ${email.toUpperCase()}  `, password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body.data.user.email).toBe(email);
  });

  it("rejects a duplicate email (case-insensitive) with 409", async () => {
    const { email } = await registerUser();
    const response = await api()
      .post("/api/auth/register")
      .send({ email: email.toUpperCase(), password: "another password 123" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it.each([
    ["an invalid email", { email: "not-an-email", password: PASSWORD }],
    ["a short password", { email: "short@example.test", password: "1234567" }],
    ["a missing password", { email: "missing@example.test" }],
    ["unknown fields", { email: "extra@example.test", password: PASSWORD, role: "admin" }]
  ])("rejects %s with 400 VALIDATION_ERROR", async (_label, body) => {
    const response = await api().post("/api/auth/register").send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });

  it("does not echo the submitted password in validation errors", async () => {
    const response = await api()
      .post("/api/auth/register")
      .send({ email: "bad", password: "secret-pw-xyz" });

    expect(response.status).toBe(400);
    expect(response.text).not.toContain("secret-pw-xyz");
  });

  it("rejects a request without a JSON body", async () => {
    const response = await api().post("/api/auth/register");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/auth/login", () => {
  it("returns an access token for valid credentials", async () => {
    const { email, user } = await registerUser();
    const response = await api()
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual({
      id: user.id,
      email,
      createdAt: expect.any(String)
    });
    expect(response.body.data.accessToken).toMatch(JWT_PATTERN);
  });

  it("rejects a wrong password with 401 INVALID_CREDENTIALS", async () => {
    const { email } = await registerUser();
    const response = await api()
      .post("/api/auth/login")
      .send({ email, password: "wrong password!" });

    expect(response.status).toBe(401);
    expect(response.body.error).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Email or password is incorrect."
    });
  });

  it("gives an unknown email the same 401 response as a wrong password", async () => {
    const response = await api()
      .post("/api/auth/login")
      .send({ email: uniqueEmail(), password: PASSWORD });

    expect(response.status).toBe(401);
    expect(response.body.error).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Email or password is incorrect."
    });
  });

  it("rejects a malformed login body with 400", async () => {
    const response = await api()
      .post("/api/auth/login")
      .send({ email: "x@example.test" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET /api/auth/me", () => {
  it("returns the current user for a valid token", async () => {
    const { auth, user, email } = await registerUser();
    const response = await api().get("/api/auth/me").set("authorization", auth);

    expect(response.status).toBe(200);
    expect(response.body.data.user).toEqual({
      id: user.id,
      email,
      createdAt: expect.any(String)
    });
  });

  it("rejects a missing token with 401", async () => {
    const response = await api().get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it.each([
    ["a garbage token", "Bearer not-a-jwt"],
    ["a non-Bearer scheme", "Basic dXNlcjpwYXNz"],
    ["an empty Bearer value", "Bearer "]
  ])("rejects %s with 401", async (_label, header) => {
    const response = await api().get("/api/auth/me").set("authorization", header);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects a token signed with a different secret", async () => {
    const { user } = await registerUser();
    const forged = jwt.sign({}, "attacker-secret-attacker-secret-attacker", {
      subject: user.id,
      issuer: "secret-diary-api",
      audience: "secret-diary-client"
    });
    const response = await api()
      .get("/api/auth/me")
      .set("authorization", `Bearer ${forged}`);

    expect(response.status).toBe(401);
  });

  it("rejects an unsigned (alg: none) token", async () => {
    const { user } = await registerUser();
    const unsigned = jwt.sign({}, "", {
      algorithm: "none",
      subject: user.id,
      issuer: "secret-diary-api",
      audience: "secret-diary-client"
    });
    const response = await api()
      .get("/api/auth/me")
      .set("authorization", `Bearer ${unsigned}`);

    expect(response.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const { user } = await registerUser();
    const expired = jwt.sign({}, process.env.JWT_SECRET as string, {
      subject: user.id,
      issuer: "secret-diary-api",
      audience: "secret-diary-client",
      expiresIn: -10
    });
    const response = await api()
      .get("/api/auth/me")
      .set("authorization", `Bearer ${expired}`);

    expect(response.status).toBe(401);
  });

  it("rejects a valid token whose user no longer exists", async () => {
    const { auth, user } = await registerUser();
    await User.destroy({ where: { id: user.id } });

    const response = await api().get("/api/auth/me").set("authorization", auth);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});
