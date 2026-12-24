import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { silentLogger } from '../logger.ts';
import { pkceChallenge } from './encoding.ts';
import { ConsentRejection, GrantError, OAUTH_PATHS, oauthRoutes } from './routes.ts';
import { Sealer } from './sealer.ts';
import { SealKind } from './types.ts';

const SECRET = 'test-oauth-secret-that-is-long-enough-0123456789';
const VERIFIER = 'a'.repeat(64);
const REDIRECT = 'http://127.0.0.1:4321/callback';

const codeSeal = z.object({
  token: z.string(),
  clientId: z.string(),
  redirectUri: z.string(),
  challenge: z.string(),
});
const refreshSeal = z.object({ token: z.string(), clientId: z.string() });
const accessSeal = z.object({ token: z.string() });

function makeApp() {
  const sealer = new Sealer({ secret: SECRET, prefix: 't1.' });
  const app = oauthRoutes({
    sealer,
    logger: silentLogger,
    requestContext: () => ({ defaultUrl: 'https://api.example' }),
    consentFields: z.object({ token: z.string().min(1) }),
    verifyConsent({ token }) {
      if (token === 'bad')
        return Promise.reject(new ConsentRejection('rejected', 'Token rejected.', { extra: 1 }));
      if (token === 'boom') return Promise.reject(new Error('unexpected'));
      return Promise.resolve({ grant: { token }, logFields: { ok: true } });
    },
    codeSeal,
    refreshSeal,
    buildCode: (grant, req) => ({
      ...grant,
      clientId: req.client_id,
      redirectUri: req.redirect_uri,
      challenge: req.code_challenge,
    }),
    clientIdOf: (d) => (d as { clientId: string }).clientId,
    grantFromCode: (d) => ({ token: (d as { token: string }).token }),
    grantFromRefresh: (d) => {
      const { token } = d as { token: string };
      if (token === 'revoked') throw new GrantError('invalid_grant', 'Revoked');
      return { token };
    },
  });
  return { app, sealer };
}

async function register(app: ReturnType<typeof makeApp>['app'], redirectUris = [REDIRECT]) {
  const res = await app.request(OAUTH_PATHS.register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: redirectUris, client_name: 'Test' }),
  });
  return { res, body: (await res.json()) as { client_id: string; error?: string } };
}

describe('oauthRoutes', () => {
  it('serves protected-resource and authorization-server metadata (with path suffix)', async () => {
    const { app } = makeApp();
    const res1 = await app.request(`${OAUTH_PATHS.resourceMetadata}/mcp`);
    expect(res1.status).toBe(200);
    expect(await res1.json()).toMatchObject({ resource: 'http://localhost/mcp' });

    const res2 = await app.request(OAUTH_PATHS.serverMetadata);
    expect(res2.status).toBe(200);
    expect(await res2.json()).toMatchObject({ token_endpoint: 'http://localhost/oauth/token' });
  });

  it('rejects invalid redirect URIs at registration', async () => {
    const { app } = makeApp();
    expect((await register(app, ['http://evil.example/cb'])).res.status).toBe(400);
    expect((await register(app, ['https://ok.example/cb#frag'])).res.status).toBe(400);
    expect((await register(app, ['not-a-url'])).res.status).toBe(400);
  });

  it('redirects GET /oauth/authorize to /connect preserving query string', async () => {
    const { app } = makeApp();
    const res = await app.request(`${OAUTH_PATHS.authorize}?client_id=x&state=s`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/connect?client_id=x&state=s');
  });

  it('runs the full authorization_code + refresh_token flow and rejects invalid requests', async () => {
    const { app, sealer } = makeApp();
    const { body: reg } = await register(app);
    const challenge = await pkceChallenge(VERIFIER);
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: reg.client_id,
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st-1',
    });

    // /oauth/request validation
    expect((await app.request(`${OAUTH_PATHS.request}?client_id=bad`)).status).toBe(400);
    const badClient = new URLSearchParams(query);
    badClient.set('client_id', 'unknown');
    expect((await app.request(`${OAUTH_PATHS.request}?${badClient.toString()}`)).status).toBe(400);

    const badRedirect = new URLSearchParams(query);
    badRedirect.set('redirect_uri', 'https://other.example/cb');
    expect((await app.request(`${OAUTH_PATHS.request}?${badRedirect.toString()}`)).status).toBe(400);

    const reqRes = await app.request(`${OAUTH_PATHS.request}?${query.toString()}`);
    expect(reqRes.status).toBe(200);
    expect(await reqRes.json()).toEqual({
      redirectHost: '127.0.0.1:4321',
      defaultUrl: 'https://api.example',
    });

    // POST /oauth/authorize failures
    const submit = (fields: Record<string, string>) =>
      app.request(OAUTH_PATHS.authorize, { method: 'POST', body: new URLSearchParams(fields) });
    expect((await submit({ client_id: 'nope' })).status).toBe(400);
    expect((await submit({ ...Object.fromEntries(query), client_id: 'bad', token: 'good' })).status).toBe(
      400,
    );
    const rej = await submit({ ...Object.fromEntries(query), token: 'bad' });
    expect(rej.status).toBe(400);
    expect(await rej.json()).toEqual({ error: 'Token rejected.' });

    // POST /oauth/authorize success
    const ok = await submit({ ...Object.fromEntries(query), token: 'alice' });
    expect(ok.status).toBe(200);
    const { redirectUrl } = (await ok.json()) as { redirectUrl: string };
    const callback = new URL(redirectUrl);
    expect(callback.searchParams.get('state')).toBe('st-1');
    const code = callback.searchParams.get('code') ?? '';

    // POST /oauth/token errors
    const tokenCall = (fields: Record<string, string>) =>
      app.request(OAUTH_PATHS.token, { method: 'POST', body: new URLSearchParams(fields) });
    expect((await tokenCall({ grant_type: 'unknown' })).status).toBe(400);
    expect(
      (
        await tokenCall({
          grant_type: 'authorization_code',
          code: 'bad',
          redirect_uri: REDIRECT,
          code_verifier: VERIFIER,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await tokenCall({
          grant_type: 'authorization_code',
          code,
          redirect_uri: 'https://wrong.example/cb',
          code_verifier: VERIFIER,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await tokenCall({
          grant_type: 'authorization_code',
          code,
          redirect_uri: REDIRECT,
          code_verifier: 'b'.repeat(64),
        })
      ).status,
    ).toBe(400);

    // POST /oauth/token success + refresh
    const tokRes = await tokenCall({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT,
      code_verifier: VERIFIER,
      client_id: reg.client_id,
    });
    expect(tokRes.status).toBe(200);
    const tokens = (await tokRes.json()) as { access_token: string; refresh_token: string };
    expect(await sealer.open(SealKind.Access, tokens.access_token, accessSeal)).toEqual({ token: 'alice' });

    // Refresh failures + success
    expect((await tokenCall({ grant_type: 'refresh_token', refresh_token: 'bad' })).status).toBe(400);
    expect(
      (
        await tokenCall({
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          client_id: 'other',
        })
      ).status,
    ).toBe(400);
    const refRes = await tokenCall({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: reg.client_id,
    });
    expect(refRes.status).toBe(200);

    // Revoked refresh token throws GrantError
    const revoked = await sealer.seal(SealKind.Refresh, { token: 'revoked', clientId: reg.client_id }, 60);
    expect((await tokenCall({ grant_type: 'refresh_token', refresh_token: revoked })).status).toBe(400);
  });
});
