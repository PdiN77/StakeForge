export type ErrorCode =
  | 'bad_request'
  | 'validation_error'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'unprocessable'
  | 'internal_error';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  validation_error: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unprocessable: 422,
  internal_error: 500,
};

/** Erro de API padronizado: { error: { code, message, details } }. */
export class ApiError extends Error {
  readonly statusCode: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.statusCode = STATUS[code];
  }
  toJSON() {
    return { error: { code: this.code, message: this.message, details: this.details ?? null } };
  }
}

export const notFound = (what: string) => new ApiError('not_found', `${what} não encontrado(a).`);
export const unprocessable = (message: string, details?: unknown) =>
  new ApiError('unprocessable', message, details);
export const conflict = (message: string, details?: unknown) =>
  new ApiError('conflict', message, details);
export const badRequest = (message: string, details?: unknown) =>
  new ApiError('bad_request', message, details);
