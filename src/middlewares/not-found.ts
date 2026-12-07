import type { Request, Response } from "express";

export function notFound(request: Request, response: Response): Response {
  return response.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: `Route ${request.method} ${request.originalUrl} was not found.`
    },
    requestId: response.locals.requestId
  });
}
