import * as z from 'zod/v4';

import type { LogLevel } from './logger.ts';
import { ANY_HOST } from './policy.ts';

const MIN_OAUTH_SECRET_LENGTH = 32;

export interface AppConfig {
  /** Default API base URL; callers may override it with the URL header. */
  apiUrl: string;
  /** Hosts callers may select. Empty means only the default API's host; "*" means any public https host. */
  allowedHosts: readonly string[];
  /** Permit http and non-public hosts. For tests and local development only. */
  allowInsecureApis: boolean;
  logLevel: LogLevel;
  /** Key for the OAuth tokens (see `oauth/`). Without it OAuth is off and only raw credentials work. */
  oauthSecret?: string | undefined;
}

export interface ConfigSpec {
  /** The env var holding the default API URL, e.g. `PG_API_URL`. */
  apiUrlVar: string;
  /** Its default value. */
  defaultApiUrl: string;
  /** The env var listing allowed hosts; `ALLOWED_API_HOSTS` unless the repo already chose another name. */
  allowedHostsVar?: string;
}

/**
 * Builds a config loader for the Worker's environment bindings. Throws with a readable message when invalid.
 * `env` is the Worker's `Env`; extra vars the provider needs are ignored here.
 */
export function configLoader(spec: ConfigSpec) {
  const { apiUrlVar, defaultApiUrl } = spec;
  const allowedHostsVar = spec.allowedHostsVar ?? 'ALLOWED_API_HOSTS';

  const envSchema = z.object({
    [apiUrlVar]: z.url({ protocol: /^https?$/ }).default(defaultApiUrl),
    [allowedHostsVar]: z.string().default(ANY_HOST),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    OAUTH_SECRET: z.string().min(MIN_OAUTH_SECRET_LENGTH).optional(),
  });

  return (env: Record<string, string | undefined>): AppConfig => {
    const parsed = envSchema.safeParse(env);
    if (!parsed.success) throw new Error(`Invalid configuration: ${z.prettifyError(parsed.error)}`);
    const data = parsed.data as Record<string, string | undefined>;
    return {
      apiUrl: data[apiUrlVar] ?? defaultApiUrl,
      allowedHosts: (data[allowedHostsVar] ?? ANY_HOST)
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean),
      allowInsecureApis: false,
      logLevel: (data.LOG_LEVEL as LogLevel | undefined) ?? 'info',
      oauthSecret: data.OAUTH_SECRET,
    };
  };
}
