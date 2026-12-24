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

Copy the scaffolding from PGMCP (`wrangler.jsonc`, `.github/workflows/{ci,deploy,preview}.yml`, `renovate.json`,
`eslint.config.js`, `prettier.config.js`, `tsconfig.base.json`, `vitest.config.ts`, `AGENTS.md`, `README.md`), then
rename the package scope and the Worker name.

## 2. Pin the shared packages, configs, and Renovate preset

Pin each package to the latest `1.x.0` tag (replace `<latest>`):

- Root `package.json` (`devDependencies`):
  `"@mcp-commons/config": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/config"`
- `packages/server/package.json` (`dependencies`):
  `"@mcp-commons/worker": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/worker"`
- `packages/web/package.json` (`dependencies`):
  `"@mcp-commons/web": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/web"`
- `packages/e2e/package.json` (`devDependencies`):
  `"@mcp-commons/e2e": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/e2e"`

The `&path:` suffix is required because MCPCommons is a monorepo.

Wire the shared tooling configs at the repo root:

- `eslint.config.js`:
  ```js
  import { mcpEslintConfig } from '@mcp-commons/config/eslint';

  export default mcpEslintConfig({ tsconfigRootDir: import.meta.dirname });
  ```
- `prettier.config.js`:
  ```js
  export { default } from '@mcp-commons/config/prettier';
  ```
- `tsconfig.base.json`:
  ```json
  {
    "extends": "@mcp-commons/config/tsconfig.base.json"
  }
  ```
- `renovate.json` (groups all `@mcp-commons/*` packages and reusable workflow pins into a single PR, and includes the
  `wrangler` type-regeneration task):
  ```json
  {
    "$schema": "https://docs.renovatebot.com/renovate-schema.json",
    "extends": ["github>Nasus20202/MCPCommons"]
  }
  ```

For `.github/workflows/{ci,deploy,preview}.yml`, call `Nasus20202/MCPCommons/.github/workflows/mcp-{ci,deploy,preview}.yml@<sha> # <latest>`.
Note that `preview.yml` must grant `contents: read`, `pull-requests: write`, and `deployments: write` so the reusable
workflow can comment on PRs and deactivate closed previews.

## 3. Server

Keep in the repo: `src/<provider>/` (the API client and its types/errors), `src/tools/` (definitions, shape),
`src/routes/` (thin `oauth.ts`, `api.ts`, `mcp.ts`), `src/http/auth.ts`, `src/app.ts`, `src/config.ts`,
`src/version.ts`.

Import directly from `@mcp-commons/worker` (avoid 1-line re-export shims):

| Need         | Import                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Logging      | `createLogger`, `silentLogger`, `LogLevel`, `LogFields`                                                                                                                                                |
| Middleware   | `limitBody`, `clientInfo`, `clientInfoFrom`, `mcpClientFrom`, `requestLogger`, `placementFrom`, `AppEnv`                                                                                               |
| Errors       | `HttpError`, `jsonError`, `errorHandler`, `ErrorKinds`                                                                                                                                                 |
| OAuth        | `oauthRoutes`, `OAUTH_PATHS`, `CONSENT_PATH`, `GrantError`, `ConsentRejection`, `Sealer`, `pkceChallenge`, `timingSafeEqualText`, `toBase64Url`, `fromBase64Url`, `SealKind`, `clientSeal`, `Lifetime` |
| Tools        | `defineTool`, `Kind`, `limitResult`, `ToolContent`, `ToolContext`, `ToolDefinition`, `registerTools`, `annotationsOf`, `toolCatalog`                                                                   |
| Results/time | `listResult`, `notFound`, `isoAt`, `isoFromNaive`                                                                                                                                                      |
| API policy   | `ApiPolicy`, `ApiNotAllowedError`, `normalizeApiUrl`, `ANY_HOST`                                                                                                                                       |
| Config       | `configLoader`                                                                                                                                                                                         |

`Sealer` takes `{ prefix, secret }` (e.g. `pg1.`, `nm1.`); subclass it if you want a typed constructor. `oauthRoutes`
implements the full stateless OAuth 2.1 flow (metadata, registration, PKCE, `/oauth/request`, `/oauth/authorize`,
`/oauth/token`); `routes/oauth.ts` only supplies the provider's consent validation, seal schemas, and optional custom
token issuance or refresh rotation.

## 4. Web

Keep in the repo: `src/pages/` (`HomePage`, `ConnectPage`, thin `NotFoundPage`), `src/lib/{api,session.svelte,constants,types/session}.ts`,
the provider's step content (`TokenStep` or `SignInStep`, `Logo`), and `src/lib/snippets.ts` exporting a
`SnippetConfig`.

Import from `@mcp-commons/web`:

- Components: `PageLayout`, `Step`, `TokenStep`, `Tabs`, `ConnectStep`, `AgentSetup`, `ToolList`, `ToolCard`,
  `CopyButton`, `ExampleList`, `NotFoundCard`, `QRDropzone`
- Lib: `api` (`readError`, `request`, `fetchTools`, `fetchAuthorizeContext`, `submitConsent`), `constants` (`MASK`,
  `mcpEndpoint`, `llmsTxtUrl`), `snippets` (`SnippetConfig`, `agentPrompt`, `headerExamples`, `oauthExamples`,
  `jsonConfig`, …), `route` (`routeOf`, `pageTitles`), `router.svelte`, `consent`, `tools` (`ToolInfo`, `ToolBadge`,
  `defaultBadge`, `toolArguments`, `toolBadge`, `summary`, `codeSegments`)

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

`test:browser` needs `NODE_OPTIONS=--experimental-strip-private-modules` so Playwright can load the shared TypeScript
from `node_modules`.

## 6. Verify

```sh
pnpm install
pnpm check              # lint, typecheck, unit tests with coverage, e2e
pnpm test:browser
pnpm test:scenarios
E2E_CLIENTS=opencode pnpm --filter <scope>/e2e test:clients
```

Then open a PR; the ruleset requires the six `CI / ...` checks.
