/** An error the HTTP layer can turn into a status code and a safe message. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, "not_found", message);
    this.name = "NotFoundError";
  }
}

/** A third-party service failed or refused the request. */
export class ProviderError extends AppError {
  constructor(
    readonly provider: string,
    message: string,
    readonly upstreamStatus?: number,
    options?: { cause?: unknown }
  ) {
    super(502, "provider_error", `${provider}: ${message}`, options);
    this.name = "ProviderError";
  }
}

/** The model answered, but not in the shape the schema requires. */
export class ModelOutputError extends AppError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(502, "model_output_invalid", message, options);
    this.name = "ModelOutputError";
  }
}
