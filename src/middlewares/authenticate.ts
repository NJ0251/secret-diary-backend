import type { NextFunction, Request, Response } from "express";

import { verifyAccessToken } from "../auth/token.js";
import { AppError } from "../errors/app-error.js";

declare module "express-serve-static-core" {
  interface Request {
    /** Set by `authenticate`; present on every route mounted behind it. */
    userId?: string;
  }
}

/** Requires `Authorization: Bearer <access token>`; otherwise responds 401. */
export function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction
): void {
  const header = request.header("authorization");
  const match = header?.match(/^Bearer ([^\s]+)$/i);
  const userId = match?.[1] ? verifyAccessToken(match[1]) : undefined;

  if (!userId) {
    throw new AppError(401, "UNAUTHORIZED", "A valid access token is required.");
  }

  request.userId = userId;
  next();
}

/** For handlers behind `authenticate`: the caller's user id. */
export function requireUserId(request: Request): string {
  if (!request.userId) {
    throw new AppError(401, "UNAUTHORIZED", "A valid access token is required.");
  }
  return request.userId;
}
