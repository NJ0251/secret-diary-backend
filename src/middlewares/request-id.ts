import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export function requestId(
  request: Request,
  response: Response,
  next: NextFunction
): void {
  const suppliedRequestId = request.header("x-request-id");

  const currentRequestId = suppliedRequestId?.trim() || randomUUID();

  response.locals.requestId = currentRequestId;
  response.setHeader("x-request-id", currentRequestId);

  next();
}
