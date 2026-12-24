import { Hono } from 'hono';
import { cors } from 'hono/cors';
import * as z from 'zod/v4';

import { limitBody } from '../http/body-limit.ts';
import type { AppEnv } from '../http/context.ts';
import { jsonError } from '../http/errors.ts';
import type { LogFields, Logger } from '../logger.ts';
import { pkceChallenge, timingSafeEqualText } from './encoding.ts';
import type { Sealer } from './sealer.ts';
import { clientSeal, Lifetime, SealKind } from './types.ts';

export const OAUTH_PATHS = {
  authorize: '/oauth/authorize',
  request: '/oauth/request',
  token: '/oauth/token',
  register: '/oauth/register',
  resourceMetadata: '/.well-known/oauth-protected-resource',
  serverMetadata: '/.well-known/oauth-authorization-server',
} as const;

const MAX_REDIRECT_URIS = 10;
/** Registration, consent and token requests are small forms or JSON; anything bigger is refused unread. */
const MAX_BODY_BYTES = 16 * 1024;
/** Where the consent screen lives: a page of the setup app, which the OAuth endpoints below feed. */
export const CONSENT_PATH = '/connect';

/** Redirect targets must be https, or plain http on the loopback interface (native and desktop clients). */
function isValidRedirectUri(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.hash) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopback(url.hostname));
  } catch {
    return false;
  }
}

const isLoopback = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

const registrationRequest = z.object({
  redirect_uris: z.array(z.string().refine(isValidRedirectUri)).min(1).max(MAX_REDIRECT_URIS),
  client_name: z.string().max(200).optional(),
});

export const authorizeRequest = z.object({
  response_type: z.literal('code'),
  client_id: z.string().min(1),
  redirect_uri: z.string().min(1),
  code_challenge: z.string().regex(/^[\w-]{43,128}$/),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(2048).optional(),
});
export type AuthorizeRequest = z.output<typeof authorizeRequest>;

const tokenRequest = z.discriminatedUnion('grant_type', [
  z.object({
    grant_type: z.literal('authorization_code'),
    code: z.string().min(1),
    redirect_uri: z.string().min(1),
    code_verifier: z.string().regex(/^[\w.~-]{43,128}$/),
    client_id: z.string().optional(),
  }),
  z.object({
    grant_type: z.literal('refresh_token'),
    refresh_token: z.string().min(1),
    client_id: z.string().optional(),
  }),
]);

/** An RFC 6749 error response. */
export class GrantError extends Error {
  override name = 'GrantError';
  readonly code: string;
  readonly status: 400 | 401;

  constructor(code: string, description: string, status: 400 | 401 = 400) {
    super(description);
    this.code = code;
    this.status = status;
  }
}

/** A rejected consent submission: the reason logged, the message shown to the user, and optional log fields. */
export class ConsentRejection extends Error {
  override name = 'ConsentRejection';
  readonly reason: string;
  readonly logFields: LogFields | undefined;

  constructor(reason: string, message: string, logFields?: LogFields) {
    super(message);
    this.reason = reason;
    this.logFields = logFields;
  }
}

/** What a provider's consent check produces: the payload sealed into the code and optional log fields. */
export interface ConsentOutcome<Grant> {
  grant: Grant;
  logFields?: LogFields;
}

/** Token response body returned by `/oauth/token`. */
export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
}

/** Provider-specific hooks for the shared stateless OAuth 2.1 authorization server. */
export interface OAuthAdapter<Grant, Consent extends Record<string, unknown>> {
  sealer: Sealer;
  logger: Logger;
  /** Extra fields added to `/oauth/request`'s JSON alongside `redirectHost` (e.g. `defaultApiUrl`). */
  requestContext?: () => Record<string, unknown>;
  /** Extra form fields required on `POST /oauth/authorize` beyond the OAuth request parameters. */
  consentFields: z.ZodType<Consent>;
  /** Validates the user's consent form (e.g. checks credentials against the upstream API) or throws `ConsentRejection`. */
  verifyConsent(fields: Consent): Promise<ConsentOutcome<Grant>>;
  /** Schema for the sealed authorization code payload (must carry `redirectUri`, `challenge`, and client id). */
  codeSeal: z.ZodType<{
    redirectUri: string;
    challenge: string;
  }>;
  /** Schema for the sealed refresh token payload. */
  refreshSeal: z.ZodType<unknown>;
  /** Builds the payload sealed into the authorization code from the verified grant and OAuth request. */
  buildCode(grant: Grant, request: AuthorizeRequest): Record<string, unknown>;
  /** Extracts the OAuth client id from a decoded code or refresh grant. */
  clientIdOf(decoded: unknown): string;
  /** Extracts the provider's grant from a decoded authorization code. */
  grantFromCode(decoded: unknown): Grant;
  /** Extracts (and optionally rotates) the provider's grant from a decoded refresh token. May throw `GrantError`. */
  grantFromRefresh(decoded: unknown): Promise<Grant> | Grant;
  /** Issues the access and refresh tokens for `grant` and `clientId`. Defaults to sealing `grant` directly. */
  issueTokens?(grant: Grant, clientId: string): Promise<TokenResponse>;
}

/**
 * A minimal, stateless OAuth 2.1 authorization server for MCP clients that cannot send a static header
 * (e.g. ChatGPT). Everything issued is a sealed blob so nothing is stored on the server.
 */
export function oauthRoutes<Grant extends Record<string, unknown>, Consent extends Record<string, unknown>>(
  adapter: OAuthAdapter<Grant, Consent>,
): Hono<AppEnv> {
  const { sealer, logger } = adapter;
  const origin = (url: string) => new URL(url).origin;

  const openClient = async (clientId: string) => sealer.open(SealKind.Client, clientId, clientSeal);

  /** Checks the client and redirect URI of an authorization request; those errors must never redirect. */
  async function validateRequest(request: AuthorizeRequest): Promise<string> {
    const client = await openClient(request.client_id);
    if (!client) throw new GrantError('invalid_client', 'Unknown client. Remove and re-add the connector.');
    if (!client.redirectUris.includes(request.redirect_uri))
      throw new GrantError('invalid_request', 'The redirect address is not registered for this client.');
    return new URL(request.redirect_uri).host;
  }

  async function defaultIssueTokens(grant: Grant, clientId: string): Promise<TokenResponse> {
    return {
      access_token: await sealer.seal(SealKind.Access, grant, Lifetime.Access),
      token_type: 'Bearer',
      expires_in: Lifetime.Access,
      refresh_token: await sealer.seal(SealKind.Refresh, { ...grant, clientId }, Lifetime.Refresh),
    };
  }

  const issueTokens = (grant: Grant, clientId: string) =>
    adapter.issueTokens ? adapter.issueTokens(grant, clientId) : defaultIssueTokens(grant, clientId);

  async function redeem(body: z.output<typeof tokenRequest>): Promise<TokenResponse> {
    if (body.grant_type === 'refresh_token') {
      const decoded = await sealer.open(SealKind.Refresh, body.refresh_token, adapter.refreshSeal);
      if (!decoded) throw new GrantError('invalid_grant', 'The refresh token is invalid or expired');
      const clientId = adapter.clientIdOf(decoded);
      if (body.client_id && body.client_id !== clientId)
        throw new GrantError('invalid_grant', 'The refresh token was issued to another client');
      const grant = await adapter.grantFromRefresh(decoded);
      return issueTokens(grant, clientId);
    }

    const decoded = await sealer.open(SealKind.Code, body.code, adapter.codeSeal);
    if (!decoded) throw new GrantError('invalid_grant', 'The authorization code is invalid or expired');
    const clientId = adapter.clientIdOf(decoded);
    if (body.redirect_uri !== decoded.redirectUri || (body.client_id && body.client_id !== clientId))
      throw new GrantError('invalid_grant', 'The code was issued for a different client or redirect');
    if (!(await timingSafeEqualText(await pkceChallenge(body.code_verifier), decoded.challenge)))
      throw new GrantError('invalid_grant', 'PKCE verification failed');
    return issueTokens(adapter.grantFromCode(decoded), clientId);
  }

  return (
    new Hono<AppEnv>()
      .use('/.well-known/*', cors())
      .use(OAUTH_PATHS.register, cors())
      .use(OAUTH_PATHS.token, cors())
      .post('/oauth/*', limitBody(MAX_BODY_BYTES))
      // Clients may append the resource's path (RFC 9728 and RFC 8414), so `…/mcp` is served too.
      .on('GET', withSuffix(OAUTH_PATHS.resourceMetadata), (c) =>
        c.json(protectedResource(origin(c.req.url))),
      )
      .on('GET', withSuffix(OAUTH_PATHS.serverMetadata), (c) => c.json(serverMetadata(origin(c.req.url))))
      .post(OAUTH_PATHS.register, async (c) => {
        const parsed = registrationRequest.safeParse(await c.req.json().catch(() => undefined));
        if (!parsed.success) {
          logger.warn('oauth register rejected: invalid redirect_uris', { ...c.get('client') });
          return c.json(
            {
              error: 'invalid_redirect_uri',
              error_description: 'redirect_uris must be https (or loopback http) URLs',
            },
            400,
          );
        }
        const clientId = await sealer.seal(SealKind.Client, { redirectUris: parsed.data.redirect_uris });
        logger.info('oauth client registered', { ...c.get('client') });
        return c.json(
          {
            client_id: clientId,
            client_name: parsed.data.client_name,
            redirect_uris: parsed.data.redirect_uris,
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'none',
          },
          201,
          { 'Cache-Control': 'no-store' },
        );
      })
      // Clients send the user here; the consent screen itself is the setup app's /connect page.
      .get(OAUTH_PATHS.authorize, (c) => {
        c.header('Cache-Control', 'no-store');
        c.header('Referrer-Policy', 'no-referrer');
        return c.redirect(`${CONSENT_PATH}${new URL(c.req.url).search}`, 302);
      })
      // What the consent screen needs to show: who is asking, and any provider defaults. Also catches bad requests.
      .get(OAUTH_PATHS.request, async (c) => {
        c.header('Cache-Control', 'no-store');
        const parsed = authorizeRequest.safeParse(c.req.query());
        if (!parsed.success) return c.json(jsonError('Invalid authorization request.'), 400);
        try {
          const redirectHost = await validateRequest(parsed.data);
          return c.json({ redirectHost, ...adapter.requestContext?.() });
        } catch (error) {
          /* v8 ignore if */
          if (!(error instanceof GrantError)) throw error;
          return c.json(jsonError(error.message), 400);
        }
      })
      .post(OAUTH_PATHS.authorize, async (c) => {
        c.header('Cache-Control', 'no-store');
        const form = Object.fromEntries(
          Object.entries(await c.req.parseBody()).filter(([, v]) => typeof v === 'string'),
        );
        const parsedReq = authorizeRequest.safeParse(form);
        const parsedFields = adapter.consentFields.safeParse(form);
        if (!parsedReq.success || !parsedFields.success)
          return c.json(jsonError('Invalid authorization request.'), 400);
        const request = parsedReq.data;

        let redirectHost: string;
        try {
          redirectHost = await validateRequest(request);
        } catch (error) {
          /* v8 ignore if */
          if (!(error instanceof GrantError)) throw error;
          return c.json(jsonError(error.message), 400);
        }

        let outcome: ConsentOutcome<Grant>;
        try {
          outcome = await adapter.verifyConsent(parsedFields.data);
        } catch (error) {
          if (!(error instanceof ConsentRejection)) throw error;
          logger.warn(`oauth consent rejected: ${error.reason}`, {
            ...c.get('client'),
            redirectHost,
            ...error.logFields,
          });
          return c.json(jsonError(error.message), 400);
        }

        const code = await sealer.seal(
          SealKind.Code,
          adapter.buildCode(outcome.grant, request),
          Lifetime.Code,
        );
        logger.info('oauth code issued', { ...c.get('client'), redirectHost, ...outcome.logFields });
        const target = new URL(request.redirect_uri);
        target.searchParams.set('code', code);
        if (request.state !== undefined) target.searchParams.set('state', request.state);
        return c.json({ redirectUrl: target.toString() });
      })
      .post(OAUTH_PATHS.token, async (c) => {
        c.header('Cache-Control', 'no-store');
        try {
          const body = tokenRequest.safeParse(await c.req.parseBody());
          if (!body.success)
            throw new GrantError('invalid_request', 'Missing or invalid parameters for this grant type');
          const tokens = await redeem(body.data);
          logger.info(`oauth token issued (${body.data.grant_type})`, { ...c.get('client') });
          return c.json(tokens);
        } catch (error) {
          /* v8 ignore if */
          if (!(error instanceof GrantError)) throw error;
          logger.warn(`oauth token rejected: ${error.code}`, { ...c.get('client'), reason: error.message });
          return c.json({ error: error.code, error_description: error.message }, error.status);
        }
      })
  );
}

const withSuffix = (path: string) => [path, `${path}/*`];

const protectedResource = (base: string) => ({
  resource: `${base}/mcp`,
  authorization_servers: [base],
  bearer_methods_supported: ['header'],
});

const serverMetadata = (base: string) => ({
  issuer: base,
  authorization_endpoint: `${base}${OAUTH_PATHS.authorize}`,
  token_endpoint: `${base}${OAUTH_PATHS.token}`,
  registration_endpoint: `${base}${OAUTH_PATHS.register}`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
});
