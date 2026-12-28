export interface ApiError {
  status: number;
  message: string;
  code?: string;
  raw?: unknown;
  details?: unknown;
  requestId?: string;
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    'message' in value
  );
}

const API_BASE_URL = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ||
  '/api'
).replace(/\/+$/, '');

type TokenProvider = () => string | null;
type UnauthorizedHandler = () => void;

let getToken: TokenProvider = () => null;
let onUnauthorized: UnauthorizedHandler = () => {};

export function configureApiClient(options: {
  getToken: TokenProvider;
  onUnauthorized: UnauthorizedHandler;
}): void {
  getToken = options.getToken;
  onUnauthorized = options.onUnauthorized;
}

function mapFriendlyMessage(status: number, serverMessage?: string): string {
  if (status === 0) {
    return 'Unable to reach the AMR Nexus server. Check your connection and try again.';
  }
  if (status === 401) {
    return 'Your session ended. Please sign in again.';
  }
  if (status === 403) {
    return 'You do not have permission to perform this action.';
  }
  if (status === 404) {
    return 'The requested record or resource was not found.';
  }
  if (status === 409) {
    return serverMessage || 'This record was modified by another user. Refresh and try again.';
  }
  if (status === 400 || status === 422) {
    return serverMessage || 'Some submitted fields are invalid. Please review and try again.';
  }
  if (status === 429) {
    return 'Too many requests. Please wait a moment before trying again.';
  }
  if (status >= 500) {
    return 'The surveillance service encountered an unexpected error. Please retry shortly.';
  }
  return serverMessage || 'Request could not be completed. Please try again.';
}

function buildUrl(path: string, params?: Record<string, string | number | boolean | null | undefined>): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const raw = `${API_BASE_URL}${cleanPath}`;
  const baseOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const url = raw.startsWith('http://') || raw.startsWith('https://') ? new URL(raw) : new URL(raw, baseOrigin);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  params?: Record<string, string | number | boolean | null | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipAuthRedirect?: boolean;
}

async function executeRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const url = buildUrl(path, options.params);
  const token = getToken();

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let bodyPayload: BodyInit | undefined;
  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      bodyPayload = options.body;
    } else {
      headers['Content-Type'] = 'application/json';
      bodyPayload = JSON.stringify(options.body);
    }
  }

  const response = await fetch(url, {
    method,
    headers,
    body: bodyPayload,
    signal: options.signal,
  });

  const requestId =
    response.headers.get('x-request-id') ??
    response.headers.get('x-correlation-id') ??
    undefined;

  const contentType = response.headers.get('content-type') || '';
  let parsedBody: unknown = null;

  if (response.status !== 204) {
    if (contentType.includes('application/json')) {
      try {
        parsedBody = await response.json();
      } catch {
        parsedBody = null;
      }
    } else {
      try {
        parsedBody = await response.text();
      } catch {
        parsedBody = null;
      }
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuthRedirect) {
      onUnauthorized();
    }

    const detailValue =
      typeof parsedBody === 'object' && parsedBody !== null && 'detail' in parsedBody
        ? (parsedBody as { detail?: unknown }).detail
        : parsedBody;

    const serverMessage =
      typeof detailValue === 'string'
        ? detailValue
        : typeof parsedBody === 'object' &&
            parsedBody !== null &&
            'message' in parsedBody &&
            typeof (parsedBody as { message?: unknown }).message === 'string'
          ? (parsedBody as { message: string }).message
          : undefined;

    const errorCode =
      typeof parsedBody === 'object' &&
      parsedBody !== null &&
      'code' in parsedBody &&
      typeof (parsedBody as { code?: unknown }).code === 'string'
        ? (parsedBody as { code: string }).code
        : undefined;

    const apiError: ApiError = {
      status: response.status,
      message: mapFriendlyMessage(
        response.status,
        response.status === 400 || response.status === 409 || response.status === 422
          ? serverMessage
          : undefined
      ),
      code: errorCode,
      raw: parsedBody,
      details: detailValue,
      requestId,
    };
    throw apiError;
  }

  return parsedBody as T;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const isIdempotentGet = method === 'GET';

  try {
    return await executeRequest<T>(path, options);
  } catch (error) {
    if (isApiError(error)) {
      throw error;
    }

    // Retry idempotent GET requests once on network failure
    if (isIdempotentGet && !(error instanceof DOMException && error.name === 'AbortError')) {
      try {
        return await executeRequest<T>(path, options);
      } catch (retryError) {
        if (isApiError(retryError)) {
          throw retryError;
        }
        throw {
          status: 0,
          message: mapFriendlyMessage(0),
          details: undefined,
        } satisfies ApiError;
      }
    }

    throw {
      status: 0,
      message: mapFriendlyMessage(0),
      details: undefined,
    } satisfies ApiError;
  }
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};
