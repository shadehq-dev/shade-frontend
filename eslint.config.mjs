// @ts-check
// Lints the kit, its starters, browser tests and scripts, in SHADE's style (SHADE's eslint.config.mjs, whose kit rules
// moved here with the kit: decision 0016 point 12).
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createConfigForNuxt } from '@nuxt/eslint-config/flat'
import { importExtensionsPlugin } from './scripts/import-extensions.mjs'

/**
 * The ignore globs of the closest `.gitmodules` above this repository. The gitignore part of Nuxt's config
 * (eslint-config-flat-gitignore) looks for one upward when the repository has none, and ignores its submodules' paths
 * as if they were this repository's. In the SHADE workspace that is the workspace's, whose `frontend/`, `shade/` and
 * `site/` would then be ignored here. This repository has no submodules, so none apply.
 */
function outerSubmoduleGlobs() {
  const here = dirname(fileURLToPath(import.meta.url))
  if (existsSync(join(here, '.gitmodules'))) return new Set()
  for (let dir = dirname(here); dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, '.gitmodules')
    if (existsSync(file)) return new Set([...readFileSync(file, 'utf8').matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map(match => `${match[1]}/**`))
  }
  return new Set()
}
const OUTER_SUBMODULES = outerSubmoduleGlobs()

/*
 * Sites read content through SHADE's read client over HTTP, never core or the database: of core, the kit uses only its
 * read client and the shapes it reads (`@shadestack/core/sdk`, `/schema`), never the plugin SDK, SHADE's test instance
 * or a Redis client (decision 0016 point 12.4; AGENTS.md).
 */
const SITES_READ_OVER_HTTP = {
  'no-restricted-imports': ['error', {
    patterns: [{
      regex: '^(@shadestack/(core(?!/(schema|sdk)$)|plugin-sdk|e2e)($|/.*)|drizzle-orm(/.*)?|postgres|sharp|ioredis(/.*)?|@modelcontextprotocol/.*)$',
      message: 'Sites read content through the read client over HTTP: of core, only @shadestack/core/sdk and /schema, never the database, the plugin SDK or SHADE\'s test instance (decision 0016 point 12).'
    }]
  }]
}

/*
 * Type-aware rules (engineering-principles.md, "Type safety"): nothing typed `any` flows on unchecked, and no promise is
 * left unhandled. They need each file's TypeScript project, so they run on the TypeScript files a package's tsconfig
 * holds; the starters (their frameworks generate their types) and the scripts outside any tsconfig are left out.
 */
const TYPED_FILES = ['packages/*/src/**/*.ts', 'packages/*/test/**/*.ts', 'e2e/*.ts', 'e2e/tests/**/*.ts', 'e2e/starters/**/*.ts']
const UNTYPED_FILES = [
  // packages/astro/tsconfig.json leaves these to `astro check` (tsconfig.astro.json).
  'packages/astro/src/blocks/index.ts', 'packages/astro/src/blocks/components.ts', 'packages/astro/src/blocks/code.ts',
  'packages/astro/test/blocks/code.test.ts', 'packages/astro/src/site/index.ts', 'packages/astro/test/blocks/parity.test.ts',
  'packages/astro/src/tree/index.ts', 'packages/astro/test/tree/tree.test.ts', 'packages/astro/test/site/Image.test.ts',
  'packages/astro/test/site/consent.test.ts',
  // packages/nuxt/tsconfig.json holds its source only.
  'packages/nuxt/test/**'
]
const typeAware = [{
  files: TYPED_FILES,
  ignores: UNTYPED_FILES,
  languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: dirname(fileURLToPath(import.meta.url)) } },
  rules: {
    '@typescript-eslint/no-unsafe-assignment': 'error',
    '@typescript-eslint/no-unsafe-member-access': 'error',
    '@typescript-eslint/no-unsafe-call': 'error',
    '@typescript-eslint/no-unsafe-return': 'error',
    '@typescript-eslint/no-unsafe-argument': 'error',
    '@typescript-eslint/no-floating-promises': 'error'
  }
}, {
  // Tests read what they check from responses, mocks and JSON as they are; a promise left floating is still refused.
  files: ['**/test/**/*.ts', 'e2e/**/*.ts'],
  rules: {
    '@typescript-eslint/no-unsafe-assignment': 'off',
    '@typescript-eslint/no-unsafe-member-access': 'off',
    '@typescript-eslint/no-unsafe-call': 'off',
    '@typescript-eslint/no-unsafe-return': 'off',
    '@typescript-eslint/no-unsafe-argument': 'off'
  }
}]

export default createConfigForNuxt({
  features: {
    stylistic: { commaDangle: 'never', braceStyle: '1tbs' }
  }
}).append(
  {
    ignores: ['**/.astro/**', '**/dist/**', '**/.output/**', '**/node_modules/**', 'e2e/playwright-report/**', 'e2e/test-results/**',
      // What the starters' frameworks generate and build (starters/).
      'starters/next/.next/**', 'starters/next/next-env.d.ts', 'starters/nuxt/.nuxt/**', 'starters/sveltekit/.svelte-kit/**', 'starters/sveltekit/build/**']
  },
  {
    plugins: { shade: { rules: { ...importExtensionsPlugin.rules } } },
    rules: {
      'vue/no-multiple-template-root': 'off',
      'vue/max-attributes-per-line': ['error', { singleline: 3 }]
    }
  },
  {
    // Node runs the TypeScript source in development and resolves no extensionless path (scripts/import-extensions.mjs).
    files: ['**/*.ts', '**/*.tsx'],
    rules: { 'shade/import-extensions': 'error' }
  },
  // A SvelteKit route's types are `./$types`, a module SvelteKit generates beside the route, never a file there.
  { files: ['starters/sveltekit/src/routes/**'], rules: { 'shade/import-extensions': 'off' } },
  // A Nuxt page is named by its path (`index.vue`, `[...slug].vue`), as Nuxt's own lint config allows.
  { files: ['starters/nuxt/app/pages/**/*.vue'], rules: { 'vue/multi-word-component-names': 'off' } },
  { files: ['packages/**', 'starters/**'], rules: SITES_READ_OVER_HTTP },
  ...typeAware
).override('gitignore', config => ({ ...config, ignores: (config.ignores ?? []).filter(glob => !OUTER_SUBMODULES.has(glob)) }))
