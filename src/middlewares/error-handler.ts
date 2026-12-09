import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

import { logger } from "../config/logger.js";
import { AppError } from "../errors/app-error.js";

interface ClientError {
  status: number;
  code: string;
  message: string;
}

/**
 * Body-parser (used by express.json) tags its errors with a stable `type`.
 * Only these known client errors are mapped; anything else stays a 500.
 */
const BODY_PARSER_ERRORS = new Map<string, ClientError>([
  [
    "entity.parse.failed",
    { status: 400, code: "INVALID_JSON", message: "Request body must be valid JSON." }
  ],
  [
    "entity.too.large",
    { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." }
  ]
]);

function getErrorType(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "type" in error) {
    return typeof error.type === "string" ? error.type : undefined;
  }

  return undefined;
}

function describeError(error: unknown): { name: string; stack?: string } {
  if (error instanceof Error) {
    const isDatabaseError = error.name.startsWith("Sequelize");
    // Database error messages can quote column values, so their stack (which
    // starts with the message) is dropped too.
    return isDatabaseError
      ? { name: error.name }
      : { name: error.name, stack: error.stack };
  }

  return { name: typeof error };
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction
): void => {
  const errorType = getErrorType(error);
  const clientError =
    errorType === undefined ? undefined : BODY_PARSER_ERRORS.get(errorType);

  if (error instanceof AppError) {
    response.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message },
      requestId: response.locals.requestId
    });
    return;
  }

  if (error instanceof ZodError) {
    // Only the field path and rule message are returned, never the input value.
    response.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      },
      requestId: response.locals.requestId
    });
    return;
  }

  if (clientError) {
    // Log only the error type: body-parser errors carry the raw request body.
    logger.warn(
      {
        errorType,
        requestId: response.locals.requestId,
        method: request.method,
        path: request.originalUrl
      },
      "Rejected request body"
    );

    response.status(clientError.status).json({
      success: false,
      error: {
        code: clientError.code,
        message: clientError.message
      },
      requestId: response.locals.requestId
    });
    return;
  }

  logger.error(
    {
      // Name and stack only: database errors carry SQL and bound values
      // (`sql`, `parameters`, `original`) that may include diary content.
      error: describeError(error),
      requestId: response.locals.requestId,
      method: request.method,
      path: request.originalUrl
    },
    "Unhandled request error"
  );

  response.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred."
    },
    requestId: response.locals.requestId
  });
};
