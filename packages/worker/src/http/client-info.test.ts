import { describe, expect, it } from 'vitest';

import {
  clientInfoFrom,
  mcpClientFrom,
  mcpMethodsFrom,
  newTraceId,
  tokenFingerprint,
} from './client-info.ts';

const tokenFrom = (headers: Headers) => headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';

describe('tokenFingerprint', () => {
  it('is short, stable and hex', async () => {
    const one = await tokenFingerprint('token-a');
    expect(one).toMatch(/^[0-9a-f]{12}$/);
    expect(await tokenFingerprint('token-a')).toBe(one);
    expect(await tokenFingerprint('token-b')).not.toBe(one);
  });
});

describe('clientInfoFrom', () => {
  it('reads the IP, fingerprints the token and trims the user agent', async () => {
    const info = await clientInfoFrom(
      new Headers({
        'CF-Connecting-IP': '203.0.113.7',
        Authorization: 'Bearer token-a',
        'User-Agent': 'agent/1.0',
      }),
      tokenFrom,
    );
    expect(info.ip).toBe('203.0.113.7');
    expect(info.tokenId).toBe(await tokenFingerprint('token-a'));
    expect(info.userAgent).toBe('agent/1.0');
  });

  it('leaves out what is missing but always sets a trace id', async () => {
    const info = await clientInfoFrom(new Headers(), tokenFrom);
    expect(info.ip).toBeUndefined();
    expect(info.tokenId).toBeUndefined();
    expect(info.userAgent).toBeUndefined();
    expect(info.traceId).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('newTraceId', () => {
  it('is short, random and hex', () => {
    const one = newTraceId();
    expect(one).toMatch(/^[0-9a-f]{8}$/);
    expect(newTraceId()).not.toBe(one);
  });
});

describe('mcpClientFrom', () => {
  it('reads clientInfo from an initialize request, single or batched', () => {
    const initialize = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'claude-code', version: '2.1' } },
    };
    expect(mcpClientFrom(initialize)).toEqual({ clientName: 'claude-code', clientVersion: '2.1' });
    expect(mcpClientFrom([{ method: 'tools/list' }, initialize])).toEqual({
      clientName: 'claude-code',
      clientVersion: '2.1',
    });
  });

  it('is undefined for any other body', () => {
    expect(mcpClientFrom({ method: 'tools/list' })).toBeUndefined();
    expect(mcpClientFrom(null)).toBeUndefined();
    expect(mcpClientFrom('text')).toBeUndefined();
  });
});

describe('mcpMethodsFrom', () => {
  it('reads method names from a single request', () => {
    expect(mcpMethodsFrom({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).toEqual(['tools/list']);
    expect(mcpMethodsFrom({ jsonrpc: '2.0', id: 2, method: 'tools/call' })).toEqual(['tools/call']);
  });

  it('reads method names from a batched request', () => {
    const batch = [
      { jsonrpc: '2.0', id: 1, method: 'initialize' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call' },
    ];
    expect(mcpMethodsFrom(batch)).toEqual(['initialize', 'tools/list', 'tools/call']);
  });

  it('skips non-request entries and empty methods', () => {
    expect(mcpMethodsFrom(null)).toEqual([]);
    expect(mcpMethodsFrom('text')).toEqual([]);
    expect(mcpMethodsFrom({ jsonrpc: '2.0', id: 1 })).toEqual([]);
    expect(mcpMethodsFrom({ method: '' })).toEqual([]);
    expect(mcpMethodsFrom([{ method: 'ping' }, null, { method: 42 }])).toEqual(['ping']);
  });
});
