# mcp-commons

Shared code for the stateless Cloudflare Workers MCP servers (PGMCP, NtfyMCP, MoodleMCP, OutlookMCP, and the next
one). Three packages, consumed as **source** (no build step) from a git dependency pinned by Renovate:

| Package               | What it holds                                                                                                                                                                                                                      | What stays in the MCP repo                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `@mcp-commons/worker` | Logger, HTTP middleware (body limit, client info, request logger, error handler), the OAuth sealer and encoding, `defineTool`/`registerTools`, tool catalog, `ApiPolicy`, config loader                                            | The provider's API client, its tools, its OAuth routes and consent form, its auth model, `app.ts`               |
| `@mcp-commons/web`    | Svelte shell: `PageLayout`, `Step`, `TokenStep`, `ConnectStep`, `AgentSetup`, `ToolList`, `ToolCard`, `CopyButton`, `ExampleList`, `Tabs`; `app.css` with a `brand` palette; route/router/consent; config snippets (`snippets.ts`) | The provider's step content, its `session`, its API calls, its `constants` (repo URL, name), its accent palette |
| `@mcp-commons/e2e`    | workerd runner, MCP client, fake model, coding-agent drivers, browser stack and Playwright fixtures, expected-file comparison, build helpers                                                                                       | The provider's mock API, its test data, its specs and scenarios                                                 |

A repo never imports another repo. Everything shared lives here.

## Consuming it

Each MCP repo pins the packages by tag in `package.json`:

```json
{
  "dependencies": {
    "@mcp-commons/worker": "github:Nasus20202/MCPCommons#semver:^0.1.0&path:/packages/worker"
  },
  "devDependencies": {
    "@mcp-commons/e2e": "github:Nasus20202/MCPCommons#semver:^0.1.0&path:/packages/e2e",
    "@mcp-commons/web": "github:Nasus20202/MCPCommons#semver:^0.1.0&path:/packages/web"
  }
}
```

pnpm resolves the tag to a commit and records it in `pnpm-lock.yaml`; a commit pin is reproducible and installs
without a registry. Renovate updates the tag when a new one is pushed (see [Releasing](#releasing)).

Tailwind does not scan `node_modules` by default, so a repo's `app.css` points at the shared components:

```css
@import 'tailwindcss';
@source '../node_modules/@mcp-commons/web/src';
@import '@mcp-commons/web/app.css';
```

and overrides the accent palette if it is not emerald:

```css
@theme {
  --color-brand-700: #4338ca;
  /* … */
}
```

## Creating a new MCP

1. **Scaffold** from the template described in [TEMPLATE.md](TEMPLATE.md): `packages/{shared,server,web,e2e}`,
   `wrangler.jsonc`, `ci.yml`/`deploy.yml`/`preview.yml`, `renovate.json`, `AGENTS.md`.
2. **Server**: keep `src/<provider>/` (client, types, errors), `src/tools/` (definitions, shape), `src/routes/`
   (oauth, api, mcp), `src/http/auth.ts`, `src/app.ts`, `src/config.ts`. Take the rest from
   `@mcp-commons/worker`:
   - `createLogger`, `silentLogger`, `LogLevel`, `LogFields`
   - `limitBody`, `clientInfo`, `clientInfoFrom`, `mcpClientFrom`, `requestLogger`, `placementFrom`, `HttpError`,
     `jsonError`, `errorHandler`
   - `Sealer`, `pkceChallenge`, `timingSafeEqualText`, `toBase64Url`, `fromBase64Url`, `SealKind`, `clientSeal`,
     `Lifetime`
   - `defineTool`, `Kind`, `limitResult`, `ToolContent`, `ToolContext`, `ToolDefinition`, `registerTools`,
     `annotationsOf`, `toolCatalog`
   - `ApiPolicy`, `ApiNotAllowedError`, `normalizeApiUrl`, `ANY_HOST`, `configLoader`
3. **Web**: keep `src/pages/`, `src/lib/{api,session.svelte,constants,types/session}.ts`, and the provider's step
   content. Take the shell components and `snippets.ts` from `@mcp-commons/web`; pass a `SnippetConfig` (server name,
   auth header, API header, credential word, purpose, check tool).
4. **E2E**: keep `src/mock/` (the mock API), `src/mock/data.ts`, `src/*.test.ts`, `src/scenarios/`. Take the
   harness from `@mcp-commons/e2e`: `startWorker`, `McpClient`, `rpc`, `expectMatchesFile`, `clientDrivers`,
   `startStack`, `browserFixtures`, `bundleWorker`, `buildWebApp`, `workerSetup`, `browserSetup`.
5. **Pin** the three packages in `package.json`, run `pnpm install`, `pnpm check`.
6. **CI**: the reusable workflow in `.github/workflows/` (or the four job names the ruleset requires).

## Releasing

Tags are `vX.Y.Z` on `main`. Pushing a tag is the version bump for every consumer:

```sh
git tag v0.2.0 && git push origin v0.2.0
```

Renovate opens a PR in each MCP repo that bumps the `#semver:^0.1.0` specifier to the new tag. The packages are
source-only, so a consumer picks up a change with `pnpm install` after the PR merges.

## Development

```sh
pnpm install
pnpm check      # lint + typecheck + unit tests
```

Tests sit next to the code (`*.test.ts`). The e2e package is exercised by the MCP repos' own suites; its pure
helpers (invoker, protocol, fake model) can be unit-tested here.
