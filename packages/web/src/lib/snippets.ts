import { llmsTxtUrl, mcpEndpoint } from './constants.ts';

/** A copyable config for one agent. */
export interface ConfigExample {
  title: string;
  code: string;
  /** Extra step after saving the config, e.g. how to sign in. */
  note?: string | undefined;
}

/** What a repo's setup page tells the agent to do, and the header that carries its credential. */
export interface SnippetConfig {
  /** The name the server gets in agents' MCP settings, e.g. `mojapg`. */
  name: string;
  /** The header that carries the credential, e.g. `Authorization`. */
  authHeader: string;
  /** The header that selects a non-default API, e.g. `X-PG-API-URL`; absent when the server has one API. */
  apiHeader?: string | undefined;
  /** The env var the Codex command reads a credential from. */
  credentialEnvVar: string;
  /** What the agent is asked to do, for the prompt's first line. */
  purpose: string;
  /** The tool to check the connection with, e.g. `list_studies`. */
  checkTool: string;
  /** The word for the credential in prose, e.g. `credential`, `token`, `access token`. */
  credentialWord: string;
  /** The word for the API in prose, e.g. `mPG API`, `ntfy server`, `Moodle site`. */
  apiWord: string;
  /** The sign-in page's name for the credential field, e.g. `mPG credential`. */
  signInCredential: string;
  /** Optional extra sentence appended to the final line of the agent prompt (e.g. a confirmation rule). */
  extraRule?: string | undefined;
}

export interface ConnectionDetails {
  /** The credential a user pasted; absent for OAuth sign-in. */
  credential?: string | undefined;
  /** Set only when the API differs from the default. */
  apiUrl?: string | undefined;
  /** The endpoint's path: `/mcp`, or a topic endpoint's. */
  path?: string | undefined;
}

/** Headers an agent must send with every request. */
export function connectionHeaders(
  config: SnippetConfig,
  { credential, apiUrl }: ConnectionDetails,
): Record<string, string> {
  return {
    ...(credential !== undefined && { [config.authHeader]: `Bearer ${credential}` }),
    ...(apiUrl && config.apiHeader && { [config.apiHeader]: apiUrl }),
  };
}

const withHeaders = (config: SnippetConfig, details: ConnectionDetails) => {
  const headers = connectionHeaders(config, details);
  return Object.keys(headers).length > 0 ? { headers } : {};
};

/** Generic remote-MCP config accepted by most agents and IDEs (shape varies slightly by client). */
export function jsonConfig(config: SnippetConfig, details: ConnectionDetails): string {
  return JSON.stringify(
    {
      mcpServers: {
        [config.name]: { type: 'http', url: mcpEndpoint(details.path), ...withHeaders(config, details) },
      },
    },
    null,
    2,
  );
}

/**
 * A prompt the user pastes into their agent, which then sets the server up by following llms.txt. It never holds
 * the credential: the agent asks for it in a temporary file, or the user signs in through OAuth.
 */
export function agentPrompt(
  config: SnippetConfig,
  { apiUrl, path }: { apiUrl?: string | undefined; path?: string | undefined } = {},
): string {
  const lines = [
    `Set up the ${config.purpose}.`,
    '',
    `1. Read the setup guide at ${llmsTxtUrl()} and follow it.`,
    `2. Add the MCP server ${mcpEndpoint(path)} to your MCP settings as "${config.name}" (remote, Streamable HTTP).`,
    `3. Sign me in. If your client supports OAuth, use it: I will paste my ${config.signInCredential} on the sign-in page. Otherwise do not ask me to paste the ${config.credentialWord} into the chat. Ask me to save it in a temporary file outside any git repository, and to tell you the file path. Never open or print that file yourself: pass it to commands with shell substitution, such as "$(cat PATH)", in the "${config.authHeader}: Bearer <${config.credentialWord}>" header, and delete the file when you are done.`,
  ];
  if (apiUrl && config.apiHeader) {
    lines.push(
      `   My ${config.apiWord} is ${apiUrl}, not the default: send it as the ${config.apiHeader} header, or enter it on the sign-in page.`,
    );
  }
  const tail = `Never write my ${config.credentialWord} into a file that is committed to git.${config.extraRule ? ` ${config.extraRule}` : ''}`;
  lines.push(`4. Check the connection with ${config.checkTool}, then tell me what you can do now.`, '', tail);
  return lines.join('\n');
}

/** Claude Code: add the server, with its headers if any. */
export function claudeCodeCommand(config: SnippetConfig, details: ConnectionDetails): string {
  const headers = Object.entries(connectionHeaders(config, details)).map(
    ([k, v]) => `  --header "${k}: ${v}"`,
  );
  return [`claude mcp add --transport http ${config.name} ${mcpEndpoint(details.path)}`, ...headers].join(
    ' \\\n',
  );
}

const tomlString = (value: string) => JSON.stringify(value);

const OPENCODE_SCHEMA = 'https://opencode.ai/config.json';

/** Codex's config.toml; static headers go in an inline table. */
export function codexConfig(config: SnippetConfig, details: ConnectionDetails): string {
  const headers = Object.entries(connectionHeaders(config, details))
    .map(([k, v]) => `${tomlString(k)} = ${tomlString(v)}`)
    .join(', ');
  const lines = [`[mcp_servers.${config.name}]`, `url = ${tomlString(mcpEndpoint(details.path))}`];
  if (headers) lines.push(`http_headers = { ${headers} }`);
  return lines.join('\n');
}

/** Codex command; with a credential, it reads it from an environment variable (it cannot set other headers). */
export function codexCommand(config: SnippetConfig, details: ConnectionDetails): string {
  const add = `codex mcp add ${config.name} --url ${mcpEndpoint(details.path)}`;
  if (details.credential === undefined) return add;
  return `export ${config.credentialEnvVar}=${details.credential}\n${add} --bearer-token-env-var ${config.credentialEnvVar}`;
}

/** OpenCode's opencode.json: a remote server, with static headers if any. */
export function opencodeConfig(config: SnippetConfig, details: ConnectionDetails): string {
  return JSON.stringify(
    {
      $schema: OPENCODE_SCHEMA,
      mcp: {
        [config.name]: {
          type: 'remote',
          url: mcpEndpoint(details.path),
          enabled: true,
          ...withHeaders(config, details),
        },
      },
    },
    null,
    2,
  );
}

/** Examples for sending the credential as a header: generic, then a file and a command per agent. */
export function headerExamples(config: SnippetConfig, details: ConnectionDetails): ConfigExample[] {
  const customApiNote = `This command cannot set the ${config.apiWord} header; use the file for a custom ${config.apiWord}.`;
  return [
    { title: 'Generic MCP config (JSON)', code: jsonConfig(config, details) },
    { title: 'Claude Code: file (.mcp.json)', code: jsonConfig(config, details) },
    { title: 'Claude Code: command', code: claudeCodeCommand(config, details) },
    { title: 'OpenCode: file (opencode.json)', code: opencodeConfig(config, details) },
    {
      title: 'OpenCode: command',
      code: 'opencode mcp add',
      note: 'Interactive, and it cannot set headers: choose “Remote”, enter the URL, then add the headers in the file above.',
    },
    { title: 'Codex: file (~/.codex/config.toml)', code: codexConfig(config, details) },
    {
      title: 'Codex: command',
      code: codexCommand(config, details),
      note: details.apiUrl && config.apiHeader ? customApiNote : undefined,
    },
  ];
}

/** Examples for OAuth sign-in: no credentials, the client runs the flow itself. */
export function oauthExamples(config: SnippetConfig): ConfigExample[] {
  const url = mcpEndpoint();
  return [
    { title: 'Generic MCP config (JSON)', code: jsonConfig(config, {}) },
    { title: 'Claude Code: file (.mcp.json)', code: jsonConfig(config, {}) },
    {
      title: 'Claude Code: command',
      code: claudeCodeCommand(config, {}),
      note: 'Then run /mcp in Claude Code and choose “Authenticate”.',
    },
    {
      title: 'OpenCode: file (opencode.json)',
      code: JSON.stringify(
        { $schema: OPENCODE_SCHEMA, mcp: { [config.name]: { type: 'remote', url } } },
        null,
        2,
      ),
    },
    {
      title: 'OpenCode: command',
      code: `opencode mcp auth ${config.name}`,
      note: 'Run it after saving the file.',
    },
    { title: 'Codex: file (~/.codex/config.toml)', code: codexConfig(config, {}) },
    {
      title: 'Codex: command',
      code: codexCommand(config, {}),
      note: `Codex detects OAuth and opens the sign-in. Later, run codex mcp login ${config.name} to sign in again.`,
    },
  ];
}
