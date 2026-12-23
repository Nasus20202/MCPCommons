/** Wildcard for ALLOWED_HOSTS: any public https host. */
export const ANY_HOST = '*';

/** A caller asked for an API base URL this server will not talk to. The message is safe to show. */
export class ApiNotAllowedError extends Error {
  override name = 'ApiNotAllowedError';
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const PRIVATE_SUFFIXES = ['.localhost', '.local', '.internal'];

/** The base URL with a single trailing slash, so endpoints are joined with a plain concatenation. */
export function normalizeApiUrl(raw: string): string {
  return `${raw.trim().replace(/\/+$/, '')}/`;
}

/** The origin of a URL, for an API that lives at the host's root (ntfy). */
function originOf(raw: string): string {
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return normalizeApiUrl(raw);
  }
}

function isPublicHostname(host: string): boolean {
  const h = host.toLowerCase();
  if (!h.includes('.') || h === 'localhost' || h.startsWith('[') || IPV4.test(h)) return false;
  return !PRIVATE_SUFFIXES.some((suffix) => h.endsWith(suffix));
}

export interface ApiPolicyConfig {
  /** The default API base URL. */
  apiUrl: string;
  /** Hosts callers may select. Empty means only the default API's host; "*" means any public https host. */
  allowedHosts: readonly string[];
  /** Permit http and non-public hosts. For tests and local development only. */
  allowInsecureApis: boolean;
  /** What the API is called in error messages, e.g. `mPG` or `Moodle`. */
  label?: string;
  /** The API lives at the host's root: a path in the URL is a mistake (ntfy, whose API is `/v1/...`). */
  originOnly?: boolean;
  /** Shapes an accepted URL, for a provider whose URLs have their own form (Moodle keeps its path, no slash). */
  normalize?: (url: string) => string;
}

/**
 * Decides which API base URLs a caller may point the Worker at. Without it, a caller-supplied URL would turn
 * the Worker into an open HTTP proxy.
 */
export class ApiPolicy {
  readonly defaultUrl: string;
  readonly #label: string;
  readonly #originOnly: boolean;
  readonly #normalize: (url: string) => string;
  readonly #allowedHosts: ReadonlySet<string>;
  readonly #allowAny: boolean;
  readonly #insecure: boolean;

  constructor(config: ApiPolicyConfig) {
    this.#originOnly = config.originOnly ?? false;
    this.#normalize = config.normalize ?? normalizeApiUrl;
    this.defaultUrl = this.#originOnly ? originOf(config.apiUrl) : this.#normalize(config.apiUrl);
    this.#label = config.label ?? 'API';
    this.#insecure = config.allowInsecureApis;
    this.#allowAny = config.allowedHosts.includes(ANY_HOST);
    const hosts = config.allowedHosts.filter((h) => h !== ANY_HOST);
    // Secure default: when nothing is listed, only the configured API's own host is allowed.
    this.#allowedHosts = new Set(
      hosts.length > 0 ? hosts : [new URL(this.defaultUrl).hostname.toLowerCase()],
    );
  }

  /** Normalises a caller-supplied API base URL, or throws ApiNotAllowedError. */
  validate(raw: string): string {
    let url: URL;
    try {
      url = new URL(raw.trim());
    } catch {
      throw new ApiNotAllowedError(`Invalid ${this.#label} URL`);
    }
    const secure = url.protocol === 'https:' || (this.#insecure && url.protocol === 'http:');
    if (!secure) throw new ApiNotAllowedError(`The ${this.#label} URL must use https`);
    if (url.username || url.password || url.search || url.hash) {
      throw new ApiNotAllowedError(`The ${this.#label} URL must not contain credentials, query or fragment`);
    }
    if (!(this.#insecure || isPublicHostname(url.hostname))) {
      throw new ApiNotAllowedError(`The ${this.#label} URL must be a public hostname`);
    }
    if (this.#originOnly && url.pathname !== '/') {
      throw new ApiNotAllowedError(`The ${this.#label} URL must be just the address, like https://host`);
    }
    if (!(this.#allowAny || this.#allowedHosts.has(url.hostname.toLowerCase()))) {
      throw new ApiNotAllowedError(`This ${this.#label} is not allowed on this server`);
    }
    return this.#originOnly ? url.origin : this.#normalize(url.toString());
  }

  /** The API for a request: the caller's choice if given (and allowed), else the default. */
  resolve(requested: string | null | undefined): string {
    const raw = requested?.trim();
    return raw ? this.validate(raw) : this.defaultUrl;
  }
}
