import { z } from "zod";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerSchema = z.strictObject({
  email,
  // 128 max keeps the hashing cost bounded; no composition rules (NIST 800-63B).
  password: z.string().min(8).max(128)
});

export const loginSchema = z.strictObject({
  email,
  // No min length on login: any wrong password is just "invalid credentials".
  password: z.string().min(1).max(128)
});
