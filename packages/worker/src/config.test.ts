import { describe, expect, it } from 'vitest';

import { configLoader } from './config.ts';
import { ANY_HOST } from './policy.ts';

const load = configLoader({ apiUrlVar: 'PG_API_URL', defaultApiUrl: 'https://api.example.test/api/' });

describe('configLoader', () => {
  it('uses the defaults when the env is empty', () => {
    expect(load({})).toEqual({
      apiUrl: 'https://api.example.test/api/',
      allowedHosts: [ANY_HOST],
      allowInsecureApis: false,
      logLevel: 'info',
      oauthSecret: undefined,
    });
  });

  it('reads the URL, allowed hosts, log level and OAuth secret', () => {
    const config = load({
      PG_API_URL: 'https://other.example.test/api/',
      ALLOWED_API_HOSTS: 'a.test, B.test ,',
      LOG_LEVEL: 'debug',
      OAUTH_SECRET: 'x'.repeat(32),
    });
    expect(config.apiUrl).toBe('https://other.example.test/api/');
    expect(config.allowedHosts).toEqual(['a.test', 'b.test']);
    expect(config.logLevel).toBe('debug');
    expect(config.oauthSecret).toBe('x'.repeat(32));
  });

  it('throws a readable message for an invalid env', () => {
    expect(() => load({ PG_API_URL: 'not a url' })).toThrow(/Invalid configuration/);
    expect(() => load({ LOG_LEVEL: 'loud' })).toThrow(/Invalid configuration/);
    expect(() => load({ OAUTH_SECRET: 'short' })).toThrow(/Invalid configuration/);
  });
});
