import { test as base } from '@playwright/test';

import { type Stack, type StackNetwork, type StackOptions, startStack } from './browser.ts';

/** What a repo's Playwright fixtures need to supply for its own server. */
export interface FixtureConfig<Network extends StackNetwork> {
  /** The Worker's name in wrangler.jsonc. */
  name: string;
  /** Starts the provider's mock API(s). */
  network: () => Network;
  /** Bindings the Worker needs in every browser test. */
  env?: Record<string, string>;
}

interface WorkerFixtures<Network extends StackNetwork> {
  /** Whether the deployment has OAuth enabled (an `OAUTH_SECRET`). Set per file with `test.use`. */
  oauth: boolean;
  stack: Stack<Network>;
}

interface TestFixtures {
  /** Forgets what the previous test did to the mock API. */
  resetMock: undefined;
}

/**
 * Playwright fixtures for a repo's browser tests: one stack per worker, reset between tests.
 * The repo's `playwright.config.ts` globalSetup must set `E2E_BUNDLE_DIR` and `E2E_WEB_DIR`.
 */
export function browserFixtures<Network extends StackNetwork>(config: FixtureConfig<Network>) {
  return base.extend<TestFixtures, WorkerFixtures<Network>>({
    oauth: [false, { option: true, scope: 'worker' }],
    stack: [
      async ({ oauth }, use) => {
        const bundleDir = process.env.E2E_BUNDLE_DIR;
        const webDir = process.env.E2E_WEB_DIR;
        if (!(bundleDir && webDir)) throw new Error('The Playwright global setup did not run');
        const options: StackOptions<Network> = {
          bundleDir,
          webDir,
          name: config.name,
          network: config.network,
          env: config.env,
          oauth,
        };
        const stack = await startStack(options);
        await use(stack);
        await stack.stop();
      },
      { scope: 'worker' },
    ],
    baseURL: async ({ stack }, use) => {
      await use(stack.url);
    },
    resetMock: [
      async ({ stack }, use) => {
        stack.network.reset();
        await use(undefined);
      },
      { auto: true },
    ],
  });
}

export { expect } from '@playwright/test';
