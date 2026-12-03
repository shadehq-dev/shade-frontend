import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BUILD_ENV, buildEnv, commandsOf, starters } from '../../scripts/starters.mjs'

/*
 * The starters' check (`pnpm test:starters`): every starter in starters/, its typecheck and its own tests when it has
 * them, then its build.
 */

const repo = fileURLToPath(new URL('../..', import.meta.url))

describe('the starters\' check (scripts/starters.mjs)', () => {
  it('finds every starter, each a private package that builds', () => {
    const found = starters(repo)
    expect(found.map(starter => starter.name)).toEqual(['astro', 'bookings', 'content-site', 'internal-tool', 'lead-site', 'next', 'nuxt', 'shop', 'shop-and-booking', 'sveltekit'])
    for (const { name, manifest } of found) {
      expect(manifest.name).toBe(`@shadestack/starter-${name}`)
      expect(manifest).toMatchObject({ private: true })
      expect(manifest.scripts?.build).toBeTruthy()
    }
  })

  it('typechecks a starter that can, runs its own tests when it has them, then builds it', () => {
    expect(commandsOf({ name: '@shadestack/starter-content-site', scripts: { typecheck: 'astro check', test: 'node --test test/', build: 'astro build' } }).map(command => command[2]))
      .toEqual(['typecheck', 'test', 'build'])
    expect(commandsOf({ name: '@shadestack/starter-astro', scripts: { typecheck: 'astro check', build: 'astro build' } }))
      .toEqual([['--filter', '@shadestack/starter-astro', 'typecheck'], ['--filter', '@shadestack/starter-astro', 'build']])
    expect(commandsOf({ name: '@shadestack/starter-nuxt', scripts: { build: 'nuxt build' } })).toEqual([['--filter', '@shadestack/starter-nuxt', 'build']])
    expect(() => commandsOf({ name: 'x', scripts: {} })).toThrow('x has no build script')
  })

  it('names the workspace root to the builds inside the SHADE workspace, and nothing outside it', () => {
    expect(buildEnv('/work/shade-workspace')).toEqual({ ...BUILD_ENV, SHADE_WORKSPACE_ROOT: '/work/shade-workspace' })
    expect(buildEnv(null)).toEqual(BUILD_ENV)
  })
})
