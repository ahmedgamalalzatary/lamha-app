import { type ApiError, type ApiErrorCode, APP_VERSION_HEADERS } from '@tawsela/shared';
import { session } from '../auth/session';
import { appBuild, blockApp } from '../version/app-update';

/** An API call that failed. `status` is 0 when the server could not be reached. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: ApiErrorCode,
    readonly retryIn?: number,
    readonly triesLeft?: number,
    /** مساعد وصّل's daily questions, with BOT_DAILY_LIMIT. */
    readonly limit?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** false for the sign-in routes: no token is sent and a 401 is not retried. */
  auth?: boolean;
  /** Extra headers for this call (the driver's spot on his offers). */
  headers?: Record<string, string>;
}

/** EXPO_PUBLIC_API_URL from the root .env (e.g. http://192.168.1.5:4000/v1 for a phone on the same Wi-Fi). */
const baseUrl = () => process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

/** The API's server without /v1: the live orders socket connects there. */
export const apiOrigin = (): string => baseUrl().replace(/\/v1\/?$/, '');

/** Where an uploaded image is served: the API's host, next to /v1 (e.g. /uploads/catalog/x.jpg). */
export const mediaUrl = (path: string | null): string | null => (path ? new URL(path, baseUrl()).href : null);

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  // A photo goes as a form; fetch sets its multipart type and boundary itself.
  const form = options.body instanceof FormData;
  if (options.body !== undefined && !form) headers['Content-Type'] = 'application/json';
  const token = options.auth === false ? null : session.accessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // L13: the build lets the API refuse one below the admin's minimum (426).
  const me = appBuild();
  if (me) {
    headers[APP_VERSION_HEADERS.build] = String(me.build);
    headers[APP_VERSION_HEADERS.platform] = me.platform;
  }
  try {
    return await fetch(`${baseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : form ? (options.body as FormData) : JSON.stringify(options.body),
    });
  } catch (e) {
    throw new ApiRequestError(0, e instanceof Error ? e.message : 'Network request failed');
  }
}

/** Sends the call, refreshing an expired access token once; a 426 blocks the app. */
async function call(path: string, options: RequestOptions): Promise<Response> {
  // A call is retried only for the session that made it, never with another account's token.
  const gen = session.generation();
  let res = await send(path, options);
  if (res.status === 401 && options.auth !== false && session.accessToken() && session.generation() === gen) {
    if ((await session.refresh()) && session.generation() === gen) res = await send(path, options);
  }
  if (res.status === 426) blockApp();
  return res;
}

function failure(status: number, data: (ApiError & { code?: ApiErrorCode; limit?: number }) | undefined): ApiRequestError {
  const message = data?.message;
  return new ApiRequestError(status, (Array.isArray(message) ? message[0] : message) ?? `HTTP ${status}`, data?.code, data?.retryIn, data?.triesLeft, data?.limit);
}

/**
 * Calls the API and returns its JSON, or throws ApiRequestError with the API's message and code.
 * An expired access token is refreshed once and the call retried; if that fails, the app signs out.
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await call(path, options);
  const data = (await res.json().catch(() => undefined)) as (ApiError & { code?: ApiErrorCode }) | undefined;
  if (!res.ok) throw failure(res.status, data);
  return data as T;
}

/** As api(), but the response itself, unread, for a body read as it arrives (مساعد وصّل's steps). */
export async function apiResponse(path: string, options: RequestOptions = {}): Promise<Response> {
  const res = await call(path, options);
  if (!res.ok) throw failure(res.status, (await res.json().catch(() => undefined)) as (ApiError & { code?: ApiErrorCode }) | undefined);
  return res;
}
