export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export function bad(code: string, status = 400): HttpError {
  return new HttpError(status, code);
}
