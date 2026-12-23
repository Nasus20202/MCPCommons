import type { TestProject } from 'vitest/node';

import { buildWebApp, bundleWorker } from './build.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Directory with the bundled Worker (`worker.js`). */
    bundleDir: string;
  }
}

/**
 * Vitest global setup for the e2e suite: bundles the Worker once and provides its directory as `inject('bundleDir')`.
 * `repoRoot` is the repo the tests run in (the cwd by default).
 */
export function workerSetup(repoRoot = process.cwd()) {
  return (project: TestProject): void => {
    project.provide('bundleDir', bundleWorker({ repoRoot }));
  };
}

/** Playwright global setup: builds the Worker and the setup page, and leaves their paths in the environment. */
export function browserSetup(repoRoot = process.cwd()) {
  return (): void => {
    process.env.E2E_BUNDLE_DIR = bundleWorker({ repoRoot });
    process.env.E2E_WEB_DIR = buildWebApp({ repoRoot });
  };
}
