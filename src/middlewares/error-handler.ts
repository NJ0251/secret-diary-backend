import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";

import { logger } from "../config/logger.js";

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

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction
): void => {
  const errorType = getErrorType(error);
  const clientError =
    errorType === undefined ? undefined : BODY_PARSER_ERRORS.get(errorType);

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
      error,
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
