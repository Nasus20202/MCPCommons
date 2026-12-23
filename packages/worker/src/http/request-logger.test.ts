import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { createLogger } from '../logger.ts';
import { clientInfo } from './client-info.ts';
import type { AppEnv } from './context.ts';
import { placementFrom, requestLogger } from './request-logger.ts';

describe('placementFrom', () => {
  it('keeps a well-formed placement and drops anything else', () => {
    expect(placementFrom(new Headers({ 'cf-placement': 'remote-LHR' }))).toBe('remote-LHR');
    expect(placementFrom(new Headers({ 'cf-placement': 'local-EWR' }))).toBe('local-EWR');
    expect(placementFrom(new Headers({ 'cf-placement': 'free text' }))).toBeUndefined();
    expect(placementFrom(new Headers())).toBeUndefined();
  });
});

describe('requestLogger', () => {
  it('logs method, path, status, duration and who called', async () => {
    const lines: string[] = [];
    const logger = createLogger('debug', (_level, line) => lines.push(line));
    const tokenFrom = () => 'token';
    const app = new Hono<AppEnv>()
      .use(clientInfo(tokenFrom))
      .use(requestLogger(logger))
      .get('/ping', (c) => c.text('pong'));

    const res = await app.request('/ping', { headers: { 'CF-Connecting-IP': '203.0.113.7' } });
    expect(res.status).toBe(200);
    const entry = JSON.parse(lines.at(-1) ?? '{}') as Record<string, unknown>;
    expect(entry).toMatchObject({ method: 'GET', path: '/ping', status: 200, ip: '203.0.113.7' });
    expect(typeof entry.ms).toBe('number');
  });

  it('shapes the path before logging it, when asked', async () => {
    const lines: string[] = [];
    const logger = createLogger('debug', (_level, line) => lines.push(line));
    const app = new Hono<AppEnv>()
      .use(clientInfo(() => 'token'))
      .use(requestLogger(logger, (path) => (path.startsWith('/mcp/') ? '/mcp/<topic>' : path)))
      .get('/mcp/secret-topic', (c) => c.text('ok'));

    await app.request('/mcp/secret-topic');
    const entry = JSON.parse(lines.at(-1) ?? '{}') as Record<string, unknown>;
    expect(entry.path).toBe('/mcp/<topic>');
    expect(lines.join('\n')).not.toContain('secret-topic');
  });
});
