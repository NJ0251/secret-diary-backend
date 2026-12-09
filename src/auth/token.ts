import jwt, { type SignOptions } from "jsonwebtoken";

import { env } from "../config/env.js";

const ISSUER = "secret-diary-api";
const AUDIENCE = "secret-diary-client";
const ALGORITHM = "HS256";

export function signAccessToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"]
  });
}

/** Returns the user id (`sub`) of a valid token, or undefined for any invalid token. */
export function verifyAccessToken(token: string): string | undefined {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      // Pinning the algorithm blocks "alg: none" and algorithm-confusion tokens.
      algorithms: [ALGORITHM],
      issuer: ISSUER,
      audience: AUDIENCE
    });

    return typeof payload === "object" && typeof payload.sub === "string"
      ? payload.sub
      : undefined;
  } catch {
    return undefined;
  }
}
