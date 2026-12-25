/** Application error with a safe, user-facing message. */
export class AppError extends Error {
  constructor(message, { status = 400, code = 'BAD_REQUEST', detail = null } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

/** Convert upstream provider HTTP errors into clear AppError messages. */
export function mapUpstreamError(status, bodyText) {
  let detail = '';
  try {
    const body = JSON.parse(bodyText);
    detail = body?.error?.message || body?.message || body?.error || '';
  } catch {
    detail = String(bodyText || '').slice(0, 300);
  }
  if (status === 401 || status === 403) {
    return new AppError('The provider rejected the API key or it has no access to this model.', {
      status: 502, code: 'INVALID_CREDENTIALS', detail,
    });
  }
  if (status === 404) {
    return new AppError('The model or endpoint was not found. Check the Base URL and model name.', {
      status: 502, code: 'MODEL_OR_ENDPOINT_NOT_FOUND', detail,
    });
  }
  if (status === 402) {
    return new AppError('The provider account has no credits left for this request. Add credits or use another provider.', {
      status: 502, code: 'INSUFFICIENT_CREDITS', detail,
    });
  }
  if (status === 429) {
    return new AppError('The provider rate limit or quota was reached. Wait and try again, or check your billing.', {
      status: 502, code: 'RATE_LIMITED', detail,
    });
  }
  if (status === 400 || status === 422) {
    return new AppError('The provider rejected the request. The model may not support this input (for example images or audio).', {
      status: 502, code: 'BAD_UPSTREAM_REQUEST', detail,
    });
  }
  if (status >= 500) {
    return new AppError('The AI provider is temporarily unavailable. Try again in a moment.', {
      status: 502, code: 'UPSTREAM_UNAVAILABLE', detail,
    });
  }
  return new AppError(`The AI provider returned an unexpected error (HTTP ${status}).`, {
    status: 502, code: 'UPSTREAM_ERROR', detail,
  });
}
