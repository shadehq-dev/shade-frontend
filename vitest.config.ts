import { defineConfig } from 'vitest/config'
import { testWorkers } from './scripts/test-workers.mjs'

// Tests live in a `test/` folder per package root, mirroring the source path (engineering-principles.md): a package's
// in `packages/<name>/test/`, the repository's own scripts' in `test/scripts/`. None needs a database, Redis or Docker
// (decision 0016 point 12.6).
const INCLUDE = ['packages/*/test/**/*.test.ts', 'packages/*/test/**/*.test.tsx', 'test/**/*.test.ts']
// The SvelteKit package's tests need Svelte's compiler, the Astro components' tests Astro's: their own projects below.
const EXCLUDE = ['packages/sveltekit/**', 'packages/astro/test/blocks/**', 'packages/astro/test/tree/**', 'packages/astro/test/site/Image.test.ts', 'packages/astro/test/site/consent.test.ts', '**/node_modules/**', '**/.data/**']

/**
 * One package's tests only: its folder (`packages/render`, `.` for the repository's scripts) in SHADE_TEST_PACKAGE,
 * which its `test` script sets (scripts/test-package.mjs). Each project then takes only the files in its `test/`.
 */
const only = process.env.SHADE_TEST_PACKAGE
const tests = only === undefined ? '' : only === '.' ? 'test/' : `${only}/test/`
// The packages with a Vitest project of their own (their vitest.config.ts).
const ownProjects = ['packages/sveltekit', 'packages/astro']

/*
 * Three projects, all run by `pnpm test`:
 * - `unit`: every package's tests and the scripts', in seconds;
 * - `sveltekit`: the SvelteKit package;
 * - `astro`: the Astro package's components (the block parity test, the node tree's conformance suite, the site's `Image`).
 * One file or a name: `pnpm test <path or part of it>`, `pnpm test -t "<test name>"`. One package:
 * `pnpm --filter <name> test`; the packages a branch changed and those that depend on them: `pnpm test:affected`
 * (scripts/test-affected.mjs).
 */
export default defineConfig({
  test: {
    // About half the cores, so a second session keeps room; SHADE_TEST_WORKERS sets it (scripts/test-workers.mjs).
    maxWorkers: testWorkers(),
    projects: [{
      test: {
        name: 'unit',
        environment: 'node',
        include: only === undefined ? INCLUDE : [`${tests}**/*.test.ts`, `${tests}**/*.test.tsx`],
        exclude: EXCLUDE
      }
    }, ...ownProjects.filter(folder => only === undefined || folder === only).map(folder => `${folder}/vitest.config.ts`)]
  }
})
