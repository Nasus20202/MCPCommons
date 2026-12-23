import { describe, expect, it } from 'vitest';

import { fromBase64Url, pkceChallenge, timingSafeEqualText, toBase64Url } from './encoding.ts';

describe('base64url', () => {
  it('round-trips bytes without padding', () => {
    const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255]);
    const text = toBase64Url(bytes);
    expect(text).not.toMatch(/[+/=]/);
    expect(fromBase64Url(text)).toEqual(bytes);
  });

  it('returns undefined for text that is not base64url', () => {
    expect(fromBase64Url('not base64!')).toBeUndefined();
  });
});

describe('pkceChallenge', () => {
  it('matches the RFC 7636 S256 example', async () => {
    // verifier "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk" → challenge from the RFC.
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('timingSafeEqualText', () => {
  it('is true only for equal text', async () => {
    expect(await timingSafeEqualText('secret', 'secret')).toBe(true);
    expect(await timingSafeEqualText('secret', 'secreT')).toBe(false);
    expect(await timingSafeEqualText('secret', 'secrets')).toBe(false);
  });
});
