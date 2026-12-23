import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface BuildOptions {
  /** The repository root: where `node_modules/.bin` and `packages/web` live. Defaults to two levels above cwd. */
  repoRoot?: string | undefined;
  /** Where the bundled Worker goes; defaults to `<repoRoot>/packages/e2e/.wrangler/e2e-bundle`. */
  bundleDir?: string | undefined;
}

/** Bundles the real Worker, exactly as `wrangler deploy` would, so the tests run what ships. */
export function bundleWorker(options: BuildOptions = {}): string {
  const repoRoot = options.repoRoot ?? resolve(process.cwd(), '../..');
  const bundleDir = options.bundleDir ?? resolve(repoRoot, 'packages/e2e/.wrangler/e2e-bundle');
  const e2eDir = resolve(repoRoot, 'packages/e2e');
  mkdirSync(bundleDir, { recursive: true });
  execFileSync(
    resolve(repoRoot, 'node_modules/.bin/wrangler'),
    ['deploy', '--dry-run', '--outdir', bundleDir],
    {
      cwd: e2eDir,
      stdio: 'pipe',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    },
  );
  return bundleDir;
}

/** Builds the setup page the way the deploy does and returns the directory the Worker serves as assets. */
export function buildWebApp(options: BuildOptions = {}): string {
  const repoRoot = options.repoRoot ?? resolve(process.cwd(), '../..');
  const webDir = resolve(repoRoot, 'packages/web');
  execFileSync(resolve(repoRoot, 'node_modules/.bin/vite'), ['build'], {
    cwd: webDir,
    stdio: 'pipe',
  });
  return resolve(webDir, 'dist');
}
