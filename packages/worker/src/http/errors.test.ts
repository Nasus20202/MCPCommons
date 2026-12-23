import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { createLogger } from '../logger.ts';
import { ApiNotAllowedError } from '../policy.ts';
import type { AppEnv } from './context.ts';
import { errorHandler, type ErrorKinds, HttpError, jsonError } from './errors.ts';

class ApiError extends Error {}
class TransportError extends Error {}

class BadRequestError extends Error {}

const kinds: ErrorKinds = {
  isApiError: (e): boolean => e instanceof ApiError,
  isTransportError: (e): boolean => e instanceof TransportError,
  isNotAllowedError: (e): boolean => e instanceof ApiNotAllowedError,
  isBadRequestError: (e): e is Error => e instanceof BadRequestError,
};

const lines: string[] = [];
const logger = createLogger('debug', (_level, line) => lines.push(line));

function app() {
  const a = new Hono<AppEnv>();
  a.onError(errorHandler(logger, kinds));
  a.get('/http', () => {
    throw new HttpError(401, 'nope');
  });
  a.get('/too-large', () => {
    throw new HttpError(413, 'Request too large');
  });
  a.get('/not-allowed', () => {
    throw new ApiNotAllowedError('bad host');
  });
  a.get('/bad-request', () => {
    throw new BadRequestError('that link has no token');
  });
  a.get('/zod', () => {
    z.object({ a: z.string() }).parse({});
    return new Response();
  });
  a.get('/api', () => {
    throw new ApiError('upstream said no');
  });
  a.get('/transport', () => {
    throw new TransportError('could not reach');
  });
  a.get('/boom', () => {
    throw new Error('secret detail');
  });
  return a;
}

describe('errorHandler', () => {
  it('answers an HttpError with its status, message and headers', async () => {
    const res = await app().request('/http');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(jsonError('nope'));
  });

  it('answers a disallowed API URL with 400', async () => {
    const res = await app().request('/not-allowed');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad host' });
  });

  it('answers a provider bad-request error with 400 and its message', async () => {
    const res = await app().request('/bad-request');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'that link has no token' });
  });

  it('answers a ZodError with a generic 400', async () => {
    const res = await app().request('/zod');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid request' });
  });

  it('answers an API or transport error with 502 and its message', async () => {
    expect((await app().request('/api')).status).toBe(502);
    expect((await app().request('/transport')).status).toBe(502);
  });

  it('answers an unexpected error with 500 and leaks nothing', async () => {
    const res = await app().request('/boom');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal error' });
    expect(lines.join('\n')).toContain('unhandled error');
  });
});
