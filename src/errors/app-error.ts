/**
 * An expected, client-facing error. The error handler sends `status`, `code`
 * and `message` as-is, so the message must be safe to show to the caller.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "AppError";
  }
}
