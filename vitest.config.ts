import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        '**/*.test.ts',
        '**/index.ts',
        // Types only.
        '**/types.ts',
        '**/types/*.ts',
        '**/context.ts',
        // Shared state that only exists in the browser.
        '**/router.svelte.ts',
        // The e2e harness drives real processes and a browser; its pure helpers are tested, the rest is exercised
        // by the MCP repos' own suites.
        'packages/e2e/src/worker.ts',
        'packages/e2e/src/browser.ts',
        'packages/e2e/src/browser-fixtures.ts',
        'packages/e2e/src/build.ts',
        'packages/e2e/src/clients.ts',
        'packages/e2e/src/global-setup.ts',
        'packages/e2e/src/mcp.ts',
        'packages/e2e/src/oauth.ts',
        'packages/e2e/src/expected.ts',
        'packages/e2e/src/fake-model.ts',
        'packages/e2e/src/run.ts',
      ],
      reporter: ['text', 'html'],
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 },
    },
  },
});
