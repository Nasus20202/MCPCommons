import { describe, expect, it } from 'vitest';

import { ApiNotAllowedError, ApiPolicy, normalizeApiUrl } from './policy.ts';

const policy = (overrides: Partial<ConstructorParameters<typeof ApiPolicy>[0]> = {}) =>
  new ApiPolicy({
    apiUrl: 'https://api.example.test/api/',
    allowedHosts: [],
    allowInsecureApis: false,
    ...overrides,
  });

describe('normalizeApiUrl', () => {
  it('adds exactly one trailing slash', () => {
    expect(normalizeApiUrl('https://x.test/api')).toBe('https://x.test/api/');
    expect(normalizeApiUrl(' https://x.test/api/// ')).toBe('https://x.test/api/');
  });
});

describe('ApiPolicy', () => {
  it('allows the default host and refuses other hosts unless listed', () => {
    const p = policy();
    expect(p.resolve(undefined)).toBe('https://api.example.test/api/');
    expect(p.validate('https://api.example.test/other')).toBe('https://api.example.test/other/');
    expect(() => p.validate('https://evil.example.test/')).toThrow(ApiNotAllowedError);
  });

  it('allows any public https host with *', () => {
    const p = policy({ allowedHosts: ['*'] });
    expect(p.validate('https://other.example.test/api')).toBe('https://other.example.test/api/');
  });

  it('refuses http, private hosts, credentials and query strings', () => {
    const p = policy({ allowedHosts: ['*'] });
    expect(() => p.validate('http://api.example.test/')).toThrow(/must use https/);
    expect(() => p.validate('https://localhost/')).toThrow(/public hostname/);
    expect(() => p.validate('https://u:p@api.example.test/')).toThrow(/credentials/);
    expect(() => p.validate('https://api.example.test/?a=1')).toThrow(/query/);
    expect(() => p.validate('not a url')).toThrow(/Invalid/);
  });

  it('rejects a path and keeps the origin as the default when originOnly is set', () => {
    const p = policy({ allowedHosts: ['*'], originOnly: true, label: 'ntfy server' });
    expect(p.defaultUrl).toBe('https://api.example.test');
    expect(p.validate('https://ntfy.example.test')).toBe('https://ntfy.example.test');
    expect(() => p.validate('https://ntfy.example.test/topic')).toThrow(/just the address/);
  });

  it('shapes accepted URLs with a custom normaliser, and the default with it', () => {
    const p = policy({
      allowedHosts: ['*'],
      apiUrl: 'https://moodle.example.edu/2025',
      normalize: (url) => url.replace(/\/+$/, ''),
    });
    expect(p.defaultUrl).toBe('https://moodle.example.edu/2025');
    expect(p.validate('https://moodle.example.edu/2025/')).toBe('https://moodle.example.edu/2025');
  });

  it('permits http and private hosts only when insecure is on', () => {
    const p = policy({ allowInsecureApis: true, allowedHosts: ['*'] });
    expect(p.validate('http://localhost:8080/')).toBe('http://localhost:8080/');
  });
});
