export class HttpError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }

  static badRequest(message: string, details?: unknown) {
    return new HttpError(400, message, details);
  }
  static unauthorized(message = "No autenticado.") {
    return new HttpError(401, message);
  }
  static forbidden(message = "No tiene permisos para realizar esta acción.") {
    return new HttpError(403, message);
  }
  static notFound(message = "Recurso no encontrado.") {
    return new HttpError(404, message);
  }
  static conflict(message: string, details?: unknown) {
    return new HttpError(409, message, details);
  }
}

export function asyncHandler<T extends (...args: any[]) => Promise<any>>(fn: T) {
  return (req: any, res: any, next: any) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
