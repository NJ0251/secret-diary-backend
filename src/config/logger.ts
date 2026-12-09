import pino from "pino";
import { env } from "./env.js";

export const logger = pino({
  level: env.LOG_LEVEL,

  redact: {
    // Defence in depth: code never logs these, but if an object containing
    // them is ever logged by mistake, the values are masked.
    paths: [
      "password",
      "passwordHash",
      "accessToken",
      "refreshToken",
      "content",
      "*.password",
      "*.passwordHash",
      "*.accessToken",
      "*.content",
      "req.body",
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]'
    ],
    censor: "[REDACTED]"
  }
});
