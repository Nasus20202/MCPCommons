import type { ErrorHandler } from 'hono';
import * as z from 'zod/v4';

import type { Logger } from '../logger.ts';
import type { AppEnv } from './context.ts';

/** An error with the HTTP status and message to return to the caller. */
export class HttpError extends Error {
  override name = 'HttpError';

  readonly status: 400 | 401 | 404 | 413 | 502;
  readonly headers: Record<string, string>;

  constructor(status: HttpError['status'], message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

export const jsonError = (message: string): { error: string } => ({ error: message });

/**
 * What the HTTP layer needs to know about a provider's errors, so it can answer with the right status and
 * message without importing the provider's client.
 */
export interface ErrorKinds {
  /** Shapes a path before it is logged, for a provider whose path carries a secret (ntfy's topic). */
  pathOf?: (path: string) => string;
  /** An error reported by the upstream API; its message is safe to show to the user. */
  isApiError(error: unknown): boolean;
  /** Anything that stopped us getting a usable answer from the upstream API (network, redirect, bad body). */
  isTransportError(error: unknown): boolean;
  /** A caller asked for an API base URL this server will not talk to. */
  isNotAllowedError(error: unknown): boolean;
  /** A caller sent something malformed that the provider can name (e.g. a Moodle app link without a token). */
  isBadRequestError?(error: unknown): error is Error;
}

/** Turns thrown errors into JSON error responses; unexpected ones are logged and reported opaquely. */
export function errorHandler(logger: Logger, kinds: ErrorKinds): ErrorHandler<AppEnv> {
  const pathOf = kinds.pathOf ?? ((path: string) => path);
  return (error, c) => {
    // Messages of the turned-away cases are fixed strings, so they are safe to log: they say why a caller was refused.
    const refused = (message: string) =>
      logger.warn(message, { ...c.get('client'), path: pathOf(c.req.path) });
    if (error instanceof HttpError) {
      if (error.status === 401) refused(`auth rejected: ${error.message}`);
      if (error.status === 413) refused('request rejected: too large');
      return c.json(jsonError(error.message), error.status, error.headers);
    }
    if (kinds.isNotAllowedError(error)) {
      const message = error.message;
      refused(`api rejected: ${message}`);
      return c.json(jsonError(message), 400);
    }
    if (kinds.isBadRequestError?.(error)) return c.json(jsonError(error.message), 400);
    if (error instanceof z.ZodError) return c.json(jsonError('Invalid request'), 400);
    if (kinds.isApiError(error) || kinds.isTransportError(error))
      return c.json(jsonError(error.message), 502);

    logger.error('unhandled error', { path: pathOf(c.req.path), error: String(error) });
    return c.json(jsonError('Internal error'), 500);
  };
}
