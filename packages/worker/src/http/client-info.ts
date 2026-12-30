import type { MiddlewareHandler } from 'hono';

import type { AppEnv, ClientInfo } from './context.ts';

const FINGERPRINT_BYTES = 6;
const TRACE_ID_BYTES = 4;
const MAX_LABEL_LENGTH = 200;

/**
 * Cloudflare sets this header itself and overwrites any value a caller sends, so it can be trusted on
 * Workers. X-Forwarded-For is deliberately ignored: callers can forge it.
 */
export const CLIENT_IP_HEADER = 'CF-Connecting-IP';

/**
 * Cloudflare sets this header itself on every request: a unique id like `8f7b3c2d1e4f5a6b-LHR` (hash +
 * datacenter). Like `CF-Connecting-IP`, it overwrites any caller-sent value, so it can be trusted on
 * Workers. Using it as the trace id lets logs be correlated with Cloudflare's own dashboard.
 */
export const CF_RAY_HEADER = 'CF-RAY';

/**
 * A short, stable identifier for a token, for correlating log lines. It is a truncated SHA-256: tokens are
 * long random strings, so this can neither be reversed nor used to guess the token. 48 bits is plenty to
 * tell users apart in logs.
 */
export async function tokenFingerprint(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest).slice(0, FINGERPRINT_BYTES), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * A short random id for one request, used as the trace id when `CF-RAY` is absent (local dev, tests).
 * Not derived from anything the caller sends.
 */
export function newTraceId(): string {
  const bytes = new Uint8Array(TRACE_ID_BYTES);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Trims a caller-supplied label to something safe to log: no control characters, bounded length. */
function label(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, MAX_LABEL_LENGTH);
  return clean === '' ? undefined : clean;
}

/** The software name and version an MCP client announces in its `initialize` request. */
export interface McpClientInfo {
  clientName?: string | undefined;
  clientVersion?: string | undefined;
}

/**
 * Reads `params.clientInfo` from an MCP `initialize` request body (single or batched). Only that handshake
 * carries it and the server is stateless, so this is the one chance to see it. Undefined for any other body.
 * The values are caller-supplied: only these two labels are returned, bounded in length.
 */
export function mcpClientFrom(body: unknown): McpClientInfo | undefined {
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  for (const message of messages) {
    if (typeof message !== 'object' || message === null) continue;
    const { method, params } = message as { method?: unknown; params?: unknown };
    if (method !== 'initialize') continue;
    const info = (params as { clientInfo?: { name?: unknown; version?: unknown } } | null | undefined)
      ?.clientInfo;
    const clientName = label(info?.name);
    const clientVersion = label(info?.version);
    return { clientName, clientVersion };
  }
  return undefined;
}

/** The JSON-RPC methods in an MCP request body (single or batched), for logging what the caller asked. */
export function mcpMethodsFrom(body: unknown): string[] {
  const messages: unknown[] = Array.isArray(body) ? body : [body];
  const methods: string[] = [];
  for (const message of messages) {
    if (typeof message !== 'object' || message === null) continue;
    const { method } = message as { method?: unknown };
    if (typeof method === 'string' && method !== '') methods.push(label(method) ?? method);
  }
  return methods;
}

/**
 * Makes `ip`, `tokenId` and `userAgent` available to later middleware and routes as `c.get('client')`.
 * `tokenFrom` extracts the caller's credential from the request headers, for the fingerprint.
 */
export function clientInfo(tokenFrom: (headers: Headers) => string): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('client', await clientInfoFrom(c.req.raw.headers, tokenFrom));
    await next();
  };
}

export async function clientInfoFrom(
  headers: Headers,
  tokenFrom: (headers: Headers) => string,
): Promise<ClientInfo> {
  const rawIp = headers.get(CLIENT_IP_HEADER)?.trim();
  const ip = rawIp === '' ? undefined : rawIp;
  const token = tokenFrom(headers);
  const tokenId = token ? await tokenFingerprint(token) : undefined;
  const userAgent = label(headers.get('User-Agent'));
  // CF-RAY is Cloudflare's own request id; fall back to a random id in local dev where it is absent.
  const traceId = label(headers.get(CF_RAY_HEADER)) ?? newTraceId();
  return { ip, tokenId, userAgent, traceId };
}
