export type ErrorCode = "not_signed_in" | "not_allowed" | "not_found" | "invalid" | "conflict" | "window_closed" | "too_many" | "failed";

const STATUS: Record<ErrorCode, number> = { not_signed_in: 401, not_allowed: 403, not_found: 404, invalid: 400, conflict: 409, window_closed: 422, too_many: 429, failed: 500 };

/** An error the person using the app can read. Anything else is logged and answered with a general message. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }

  get status(): number {
    return STATUS[this.code];
  }
}
