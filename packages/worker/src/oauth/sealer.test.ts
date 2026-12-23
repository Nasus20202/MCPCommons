import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { Sealer } from './sealer.ts';

const SECRET = 'x'.repeat(40);
const payload = z.object({ credential: z.string().min(1) });

const sealer = (now = () => 1_000_000) => new Sealer({ prefix: 't1.', secret: SECRET, now });

describe('Sealer', () => {
  it('seals and opens a payload of the same kind', async () => {
    const s = sealer();
    const sealed = await s.seal('access', { credential: 'abc' });
    expect(sealed.startsWith('t1.')).toBe(true);
    expect(await s.open('access', sealed, payload)).toEqual({ credential: 'abc' });
  });

  it('refuses a payload of another kind, another prefix, a tampered one or an expired one', async () => {
    const s = sealer();
    const sealed = await s.seal('access', { credential: 'abc' }, 60);
    expect(await s.open('refresh', sealed, payload)).toBeUndefined();
    expect(await s.open('access', sealed, z.object({ other: z.string() }))).toBeUndefined();
    expect(await s.open('access', `t2.${sealed.slice(3)}`, payload)).toBeUndefined();
    expect(await s.open('access', `${sealed.slice(0, -2)}xx`, payload)).toBeUndefined();
    expect(await sealer(() => 1_000_000 + 61_000).open('access', sealed, payload)).toBeUndefined();
  });

  it('recognises its own prefix only', () => {
    const s = sealer();
    expect(s.isSealed('t1.abc')).toBe(true);
    expect(s.isSealed('pgc1.abc')).toBe(false);
  });
});
