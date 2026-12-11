/** Operational error with an HTTP status and a stable machine-readable code. */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message, details) { return new ApiError(400, 'BAD_REQUEST', message, details); }
  static unauthorized(message = 'Authentication required') { return new ApiError(401, 'UNAUTHORIZED', message); }
  static forbidden(message = 'You do not have permission to perform this action') { return new ApiError(403, 'FORBIDDEN', message); }
  static notFound(message = 'Resource not found') { return new ApiError(404, 'NOT_FOUND', message); }
  static conflict(message) { return new ApiError(409, 'CONFLICT', message); }
  static unavailable(code, message) { return new ApiError(503, code, message); }
}
