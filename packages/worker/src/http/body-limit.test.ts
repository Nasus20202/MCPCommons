import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { limitBody } from './body-limit.ts';
import { HttpError } from './errors.ts';

describe('limitBody', () => {
  it('passes a body within the limit and rejects a larger one with 413', async () => {
    const app = new Hono();
    app.onError((error, c) =>
      error instanceof HttpError ? c.json({ error: error.message }, error.status) : c.text('other', 500),
    );
    app.post('/small', limitBody(16), (c) => c.text('ok'));

    expect((await app.request('/small', { method: 'POST', body: 'tiny' })).status).toBe(200);
    const big = await app.request('/small', { method: 'POST', body: 'x'.repeat(100) });
    expect(big.status).toBe(413);
    expect(await big.json()).toEqual({ error: 'Request too large' });
  });
});
