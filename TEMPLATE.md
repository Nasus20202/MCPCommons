# Creating a new MCP from MCPCommons

The four existing servers (PGMCP, NtfyMCP, MoodleMCP, OutlookMCP) are the reference. This is the checklist for a
fifth. The rule: **only code that talks to the provider lives in the MCP repo**; everything else comes from
MCPCommons.

## 1. Repo layout

```
packages/
  shared/    types and pure logic used by both sides (API bodies, header names, credential encoding)
  server/    the Worker: app.ts, mcp.ts, <provider>/ (client, types, errors), tools/, routes/, http/auth.ts, config.ts
  web/       Svelte 5 + Tailwind 4 setup page and /connect consent screen
  e2e/       mock API + data, specs, scenarios
```

Copy the scaffolding from PGMCP (`wrangler.jsonc`, `ci.yml`, `deploy.yml`, `preview.yml`, `renovate.json`,
`eslint.config.js`, `.prettierrc.json`, `tsconfig.base.json`, `vitest.config.ts`, `AGENTS.md`, `README.md`), then
rename the package scope and the Worker name.

## 2. Pin the shared packages

```json
{
  "dependencies": {
    "@mcp-commons/worker": "github:Nasus20202/MCPCommons#semver:^1.16.0&path:/packages/worker"
  },
  "devDependencies": {
    "@mcp-commons/e2e": "github:Nasus20202/MCPCommons#semver:^1.16.0&path:/packages/e2e",
    "@mcp-commons/web": "github:Nasus20202/MCPCommons#semver:^1.16.0&path:/packages/web"
  }
}
```

The path suffix is required: the shared repo is a monorepo. Renovate tracks these through the custom manager in the
shared preset.

## 3. Server

Keep in the repo: `src/<provider>/` (the API client and its types/errors), `src/tools/` (definitions, shape),
`src/routes/` (oauth, api, mcp), `src/http/auth.ts`, `src/app.ts`, `src/config.ts`, `src/version.ts`.

Import from `@mcp-commons/worker`:

| Need          | Import                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Logging       | `createLogger`, `silentLogger`, `LogLevel`, `LogFields`                                                                              |
| Middleware    | `limitBody`, `clientInfo`, `clientInfoFrom`, `mcpClientFrom`, `requestLogger`, `placementFrom`                                       |
| Errors        | `HttpError`, `jsonError`, `errorHandler`, `ErrorKinds`                                                                               |
| OAuth sealing | `Sealer`, `pkceChallenge`, `timingSafeEqualText`, `toBase64Url`, `fromBase64Url`, `SealKind`, `clientSeal`, `Lifetime`               |
| Tools         | `defineTool`, `Kind`, `limitResult`, `ToolContent`, `ToolContext`, `ToolDefinition`, `registerTools`, `annotationsOf`, `toolCatalog` |
| API policy    | `ApiPolicy`, `ApiNotAllowedError`, `normalizeApiUrl`, `ANY_HOST`                                                                     |
| Config        | `configLoader`                                                                                                                       |

`Sealer` takes a `prefix` (e.g. `pg1.`, `nm1.`) and the secret; `configLoader` takes the env var names. The
provider's own auth model (device pairing, token, site, OAuth) stays in `routes/oauth.ts` and `http/auth.ts`.

## 4. Web

Keep in the repo: `src/pages/` (Home, Connect, NotFound), `src/lib/{api,session.svelte,constants,types/session}.ts`,
the provider's step content (`TokenStep`, `SignInStep`, `QRDropzone`, `Logo`), and its `snippets.ts` exporting a
`SnippetConfig`.

Import from `@mcp-commons/web`:

- Components: `PageLayout`, `Step`, `TokenStep`, `Tabs`, `ConnectStep`, `AgentSetup`, `ToolList`, `ToolCard`,
  `CopyButton`, `ExampleList`
- Lib: `constants` (`MASK`, `mcpEndpoint`, `llmsTxtUrl`), `snippets` (`SnippetConfig`, `agentPrompt`,
  `headerExamples`, `oauthExamples`, `jsonConfig`, …), `route` (`routeOf`, `pageTitles`), `router.svelte`,
  `consent`, `tools`

`SnippetConfig` is where the provider's wording lives:

```ts
export const snippetConfig: SnippetConfig = {
  name: 'mojapg', // the name agents register the server under
  authHeader: 'Authorization',
  apiHeader: 'X-PG-API-URL', // omit when the server has one API
  credentialEnvVar: 'PG_MCP_CREDENTIAL',
  purpose: 'Moja PG (mPG) MCP server so you can read my grades, timetable and messages',
  checkTool: 'list_studies',
  credentialWord: 'credential',
  apiWord: 'mPG API',
  signInCredential: 'mPG credential',
};
```

`app.css` pulls in the shared styles and sets the accent palette:

```css
@import 'tailwindcss';
@source '../node_modules/@mcp-commons/web/src';
@import '@mcp-commons/web/app.css';

@theme {
  --color-brand-700: #0369a1;
  /* … the rest of the brand scale */
}
```

## 5. E2E

Keep in the repo: `src/mock/` (the mock API and its data), `src/*.test.ts`, `src/scenarios/`, `src/expected/`.

Import from `@mcp-commons/e2e`:

| Need                | Import                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Worker in workerd   | `startWorker`, `RunningWorker`, `OAUTH_SECRET`                                                                                 |
| MCP client          | `McpClient`, `rpc`, `textOf`, `ToolResult`                                                                                     |
| Expected files      | `expectMatchesFile`                                                                                                            |
| Coding-agent matrix | `clientDrivers`, `installed`, `ClientDriver`, `ClientRun`, `startFakeModel`, `run`, `authorizationUrl`, `approveAuthorization` |
| Browser stack       | `startStack`, `browserFixtures`, `Stack`, `StackNetwork`                                                                       |
| Builds              | `bundleWorker`, `buildWebApp`, `workerSetup`, `browserSetup`                                                                   |

`world.ts` keeps the provider's mock factory and passes it to `startWorker` with the Worker's name and default env:

```ts
world.worker = await startWorker({
  bundleDir: inject('bundleDir'),
  name: 'pg-mcp',
  network: world.network,
  defaults: { PG_API_URL: API_URL, ALLOWED_API_HOSTS: '' },
  env,
});
```

`playwright.config.ts` and the `test:browser` script need
`NODE_OPTIONS=--experimental-strip-private-modules` so Playwright can load the shared TypeScript from
`node_modules`.

## 6. Verify

```sh
pnpm install
pnpm check              # lint, typecheck, unit tests with coverage, e2e
pnpm test:browser
pnpm test:scenarios
E2E_CLIENTS=opencode pnpm --filter <scope>/e2e test:clients
```

Then open a PR; the ruleset requires the six checks.
