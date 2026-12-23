import * as z from 'zod/v4';

import { fromBase64Url, toBase64Url } from './encoding.ts';

const IV_BYTES = 12;

const envelope = z.object({ exp: z.number().optional() }).loose();

export interface SealerOptions {
  /**
   * Prefix of every sealed value, e.g. `pg1.` or `nm1.`. It keeps a raw credential from being mistaken for one of
   * ours, and keeps two servers' tokens from opening each other's.
   */
  prefix: string;
  secret: string;
  now?: () => number;
}

/**
 * Seals small JSON payloads into opaque, tamper-proof strings (AES-256-GCM). This is what keeps the OAuth
 * flow stateless: client ids, authorization codes and access/refresh tokens are not looked up anywhere,
 * they carry their own contents, readable only with the server's secret.
 *
 * The `kind` is authenticated along with the payload, so e.g. an access token cannot be replayed as a
 * refresh token.
 */
export class Sealer {
  readonly #prefix: string;
  readonly #secret: string;
  readonly #now: () => number;
  #key: Promise<CryptoKey> | undefined;

  constructor(options: SealerOptions) {
    this.#prefix = options.prefix;
    this.#secret = options.secret;
    this.#now = options.now ?? Date.now;
  }

  /** The AES key, derived from the secret on first use. */
  #cryptoKey(): Promise<CryptoKey> {
    this.#key ??= crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(this.#secret))
      .then((material) => crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']));
    return this.#key;
  }

  /** True for strings that look like ours, so raw credentials are never mistaken for them. */
  isSealed(value: string): boolean {
    return value.startsWith(this.#prefix);
  }

  /** Seals `data`; without `ttlSeconds` the result never expires. */
  async seal(kind: string, data: object, ttlSeconds?: number): Promise<string> {
    const exp = ttlSeconds === undefined ? undefined : Math.floor(this.#now() / 1000) + ttlSeconds;
    const plain = new TextEncoder().encode(JSON.stringify({ ...data, exp }));
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(kind) },
      await this.#cryptoKey(),
      plain,
    );
    return this.#prefix + toBase64Url(new Uint8Array([...iv, ...new Uint8Array(cipher)]));
  }

  /** The payload if `value` is an intact, unexpired seal of this `kind` whose contents match `schema`. */
  async open<S extends z.ZodType>(kind: string, value: string, schema: S): Promise<z.output<S> | undefined> {
    const bytes = value.startsWith(this.#prefix)
      ? fromBase64Url(value.slice(this.#prefix.length))
      : undefined;
    if (!bytes || bytes.length <= IV_BYTES) return undefined;
    try {
      const plain = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: bytes.slice(0, IV_BYTES),
          additionalData: new TextEncoder().encode(kind),
        },
        await this.#cryptoKey(),
        bytes.slice(IV_BYTES),
      );
      const json: unknown = JSON.parse(new TextDecoder().decode(plain));
      const { exp } = envelope.parse(json);
      if (exp !== undefined && exp * 1000 <= this.#now()) return undefined;
      const parsed = schema.safeParse(json);
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }
}
