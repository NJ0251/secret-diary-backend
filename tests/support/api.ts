import { randomUUID } from "node:crypto";
import request from "supertest";

import { app } from "../../src/app.js";

export const api = () => request(app);

/** Unique per call, so test files can run in parallel against one database. */
export function uniqueEmail(): string {
  return `user-${randomUUID()}@example.test`;
}

export const PASSWORD = "correct horse battery staple";

export async function registerUser(email = uniqueEmail(), password = PASSWORD) {
  const response = await api().post("/api/auth/register").send({ email, password });

  if (response.status !== 201) {
    throw new Error(`registerUser failed with ${response.status}`);
  }

  const data = response.body.data as {
    user: { id: string; email: string };
    accessToken: string;
  };

  return { ...data, email, password, auth: `Bearer ${data.accessToken}` };
}
