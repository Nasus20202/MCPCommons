# mcp-commons

Shared code for the stateless Cloudflare Workers MCP servers (PGMCP, NtfyMCP, MoodleMCP, OutlookMCP, and the next
one). Four packages, consumed as **source** (no build step) from git dependencies pinned by Renovate, plus reusable
GitHub Actions workflows and a Renovate preset:

| Package               | What it holds                                                                                                                                                                                                                                                              | What stays in the MCP repo                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `@mcp-commons/worker` | Logger, HTTP middleware (body limit, client info, request logger, error handler), OAuth sealer/encoding and `oauthRoutes`, `defineTool`/`registerTools`, tool catalog, `listResult`/`notFound`, time helpers, `ApiPolicy`, `configLoader`                                  | The provider's API client, its tools, its OAuth consent/token adapter, its auth model, `app.ts`                  |
| `@mcp-commons/web`    | Svelte shell: `PageLayout`, `Step`, `TokenStep`, `ConnectStep`, `AgentSetup`, `ToolList`, `ToolCard`, `CopyButton`, `ExampleList`, `Tabs`, `NotFoundCard`, `QRDropzone`; `app.css` with a `brand` palette; `api`, `route`, `router.svelte`, `consent`, `snippets`, `tools` | The provider's step content, its `session`, its provider-specific API calls, its `constants`, its accent palette |
| `@mcp-commons/e2e`    | workerd runner, MCP client, fake model, coding-agent drivers, browser stack and Playwright fixtures, expected-file comparison, build helpers                                                                                                                               | The provider's mock API, its test data, its specs and scenarios                                                  |
| `@mcp-commons/config` | Shared ESLint flat config (`./eslint`), Prettier config (`./prettier`), and TypeScript base config (`./tsconfig.base.json`)                                                                                                                                                | Any repo-specific ESLint `ignores`                                                                               |

A repo never imports another repo. Everything shared lives here.

## Consuming it

Each MCP repo pins the packages by tag in its `package.json` files (replace `<latest>` with the current `1.x.0` tag):

```json
{
  "dependencies": {
    "@mcp-commons/worker": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/worker",
    "@mcp-commons/web": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/web"
  },
  "devDependencies": {
    "@mcp-commons/config": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/config",
    "@mcp-commons/e2e": "github:Nasus20202/MCPCommons#semver:^<latest>&path:/packages/e2e"
  }
}
```

pnpm resolves the tag to a commit and records it in `pnpm-lock.yaml`; a commit pin is reproducible and installs
without a registry. Extending the repo's Renovate preset (`default.json`) groups all `@mcp-commons/*` packages and
reusable workflow pins into a single PR:

```json
{
  "$schema": "https://docs.renovatebot.com/renovate-schema.json",
  "extends": ["github>Nasus20202/MCPCommons"]
}
```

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

See [TEMPLATE.md](TEMPLATE.md) for the full step-by-step checklist. In short:

1. **Scaffold** from PGMCP (`packages/{shared,server,web,e2e}`, `wrangler.jsonc`, `.github/workflows/{ci,deploy,preview}.yml`,
   `renovate.json`, `eslint.config.js`, `prettier.config.js`, `tsconfig.base.json`, `vitest.config.ts`, `AGENTS.md`).
2. **Server**: keep `src/<provider>/` (client, types, errors), `src/tools/` (definitions, shape), thin `src/routes/`
   (delegating OAuth to `oauthRoutes`), `src/http/auth.ts`, `src/app.ts`, `src/config.ts`. Take the rest from
   `@mcp-commons/worker`.
3. **Web**: keep `src/pages/`, `src/lib/{api,session.svelte,constants,types/session}.ts`, and the provider's step
   content. Take the shell components (`PageLayout`, `Step`, `ConnectStep`, `AgentSetup`, `ToolList`, `NotFoundCard`,
   `QRDropzone`, …) and `lib/{api,route,router.svelte,consent,snippets,tools}` from `@mcp-commons/web`.
4. **E2E**: keep `src/mock/`, `src/*.test.ts`, `src/scenarios/`, `src/expected/`. Take the harness from
   `@mcp-commons/e2e`.
5. **Config & CI**: extend `@mcp-commons/config` for ESLint/Prettier/TypeScript, extend `github>Nasus20202/MCPCommons`
   in `renovate.json`, and call `.github/workflows/mcp-{ci,deploy,preview}.yml`.

## Releasing

Every push to `main` that passes CI is tagged `1.<minor>.0` automatically, plus the moving `1.<minor>` and `1` tags.
Renovate opens one grouped `MCPCommons` PR in each MCP repo updating the `#semver:` package specifiers and the
pinned workflow digests together.

## Development

```sh
pnpm install
pnpm check      # lint + typecheck + unit tests
```

Tests sit next to the code (`*.test.ts`). The e2e package is exercised by the MCP repos' own suites; its pure
helpers (invoker, protocol) are unit-tested here.
