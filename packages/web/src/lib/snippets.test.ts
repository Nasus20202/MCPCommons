import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  agentPrompt,
  claudeCodeCommand,
  codexCommand,
  codexConfig,
  connectionHeaders,
  headerExamples,
  jsonConfig,
  oauthExamples,
  opencodeConfig,
  type SnippetConfig,
} from './snippets.ts';

const config: SnippetConfig = {
  name: 'mojapg',
  authHeader: 'Authorization',
  apiHeader: 'X-PG-API-URL',
  credentialEnvVar: 'PG_MCP_CREDENTIAL',
  purpose: 'Moja PG MCP server',
  checkTool: 'list_studies',
  credentialWord: 'credential',
  apiWord: 'mPG API',
  signInCredential: 'mPG credential',
};

beforeEach(() => vi.stubGlobal('location', { origin: 'https://mcp.example' }));

describe('connectionHeaders', () => {
  it('sends the auth header, and the API header only for a non-default API', () => {
    expect(connectionHeaders(config, { credential: 'c' })).toEqual({ Authorization: 'Bearer c' });
    expect(connectionHeaders(config, { credential: 'c', apiUrl: 'https://a.test/' })).toEqual({
      Authorization: 'Bearer c',
      'X-PG-API-URL': 'https://a.test/',
    });
    expect(connectionHeaders(config, {})).toEqual({});
  });
});

describe('configs', () => {
  it('renders a generic JSON config', () => {
    const parsed = JSON.parse(jsonConfig(config, { credential: 'c' })) as {
      mcpServers: Record<string, unknown>;
    };
    expect(parsed.mcpServers.mojapg).toEqual({
      type: 'http',
      url: 'https://mcp.example/mcp',
      headers: { Authorization: 'Bearer c' },
    });
  });

  it('renders per-agent commands and files', () => {
    expect(claudeCodeCommand(config, { credential: 'c' })).toContain(
      'claude mcp add --transport http mojapg https://mcp.example/mcp',
    );
    expect(codexConfig(config, { credential: 'c' })).toContain('[mcp_servers.mojapg]');
    expect(codexCommand(config, { credential: 'c' })).toContain('export PG_MCP_CREDENTIAL=c');
    expect(JSON.parse(opencodeConfig(config, {}))).toMatchObject({
      mcp: { mojapg: { type: 'remote', url: 'https://mcp.example/mcp' } },
    });
  });

  it('lists the same examples for headers and OAuth, without credentials in the OAuth ones', () => {
    const titles = (list: { title: string }[]) => list.map((e) => e.title);
    expect(titles(oauthExamples(config))).toEqual(titles(headerExamples(config, { credential: 'c' })));
    expect(oauthExamples(config).every((e) => !/Bearer|token-env/.test(e.code))).toBe(true);
  });

  it('writes a prompt naming the check tool, the API header when custom, and any extra rule', () => {
    expect(agentPrompt(config)).toContain('list_studies');
    expect(agentPrompt(config, { apiUrl: 'https://a.test/' })).toContain('X-PG-API-URL');
    expect(agentPrompt(config)).not.toContain('X-PG-API-URL');
    expect(agentPrompt({ ...config, extraRule: 'Ask before sending.' })).toContain('Ask before sending.');
  });
});
