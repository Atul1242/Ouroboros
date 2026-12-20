/** Typed errors thrown by adapters/handlers and mapped to HTTP in one place (api handler). */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(
    message: string,
    readonly errors: { path: string; message: string }[] = [],
  ) {
    super(400, 'Invalid request', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "This link doesn't give access to that trip.") {
    super(403, 'Forbidden', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, 'Not found', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, 'Conflict', message);
  }
}
