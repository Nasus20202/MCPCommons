import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const DEFAULT_PROJECTS = [
  './packages/shared/tsconfig.json',
  './packages/server/tsconfig.json',
  './packages/e2e/tsconfig.json',
  './packages/web/tsconfig.json',
];

/**
 * Shared ESLint flat config for the MCP server repositories.
 * @param {{ tsconfigRootDir: string; ignores?: string[]; projects?: string[] }} options
 */
export function mcpEslintConfig({ tsconfigRootDir, ignores = [], projects = DEFAULT_PROJECTS }) {
  return defineConfig(
    globalIgnores([
      '**/dist/',
      '**/.wrangler/',
      '**/node_modules/',
      '**/coverage/',
      'packages/server/worker-configuration.d.ts',
      ...ignores,
    ]),

    js.configs.recommended,
    tseslint.configs.recommendedTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    svelte.configs.recommended,

    {
      languageOptions: {
        parserOptions: {
          project: projects,
          tsconfigRootDir,
          extraFileExtensions: ['.svelte'],
        },
      },
      plugins: { 'simple-import-sort': simpleImportSort },
      rules: {
        'no-console': 'error',
        'simple-import-sort/imports': 'error',
        'simple-import-sort/exports': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-non-null-assertion': 'warn',
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      },
    },

    // Svelte files: let the TypeScript parser handle <script lang="ts">, and browser globals apply.
    {
      files: ['**/*.svelte', '**/*.svelte.ts'],
      languageOptions: { globals: globals.browser, parserOptions: { parser: tseslint.parser } },
    },
    { files: ['packages/web/**'], languageOptions: { globals: globals.browser } },

    // Tool configuration files are not part of any tsconfig, so they cannot be type-checked.
    {
      files: ['**/*.config.{js,ts}'],
      languageOptions: { globals: globals.node },
      extends: [tseslint.configs.disableTypeChecked],
    },

    // Must come last: turns off rules that conflict with Prettier.
    svelte.configs.prettier,
    prettier,
  );
}
