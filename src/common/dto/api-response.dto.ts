export class ApiResponse<T> {
  data: T;
  meta: Record<string, unknown> | null;

  constructor(data: T, meta: Record<string, unknown> | null = null) {
    this.data = data;
    this.meta = meta;
  }

  static success<T>(data: T, meta: Record<string, unknown> | null = null): ApiResponse<T> {
    return new ApiResponse(data, meta);
  }
}

export class ApiErrorResponse {
  error: {
    code: string;
    message: string;
    fieldErrors: FieldError[];
    traceId: string;
  };

  constructor(code: string, message: string, fieldErrors: FieldError[] = [], traceId: string = '') {
    this.error = { code, message, fieldErrors, traceId };
  }
}

export interface FieldError {
  field: string;
  message: string;
}
