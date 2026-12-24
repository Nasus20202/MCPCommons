import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchAuthorizeContext, fetchTools, request, submitConsent } from './api.ts';

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('api helpers', () => {
  it('returns parsed JSON and surfaces backend error messages or status', async () => {
    mockFetch(200, { ok: true });
    expect(await request<{ ok: boolean }>('/api/ping')).toEqual({ ok: true });

    mockFetch(500, { error: 'boom' });
    await expect(request('/api/ping')).rejects.toThrow('boom');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 502 })));
    await expect(request('/api/ping')).rejects.toThrow('502');
  });

  it('loads tools, authorize context, and submits consent', async () => {
    mockFetch(200, { tools: [{ name: 'a', description: 'd', readOnly: true, inputSchema: {} }] });
    expect(await fetchTools()).toHaveLength(1);

    const ctxFetch = mockFetch(200, { redirectHost: 'localhost' });
    expect(await fetchAuthorizeContext('?client_id=c')).toEqual({ redirectHost: 'localhost' });
    expect(ctxFetch.mock.calls[0]?.[0]).toBe('/oauth/request?client_id=c');

    const subFetch = mockFetch(200, { redirectUrl: 'http://localhost/cb?code=1' });
    expect(await submitConsent({ client_id: 'c', token: 't' })).toBe('http://localhost/cb?code=1');
    expect(subFetch.mock.calls[0]?.[0]).toBe('/oauth/authorize');
    expect(subFetch.mock.calls[0]?.[1]?.method).toBe('POST');
  });
});
