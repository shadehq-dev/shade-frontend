import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { minifySync, transformWithOxc } from 'vite'
import { describe, expect, it } from 'vitest'

/*
 * What a page's browser bundle carries for SHADE's client islands and widgets (decision 0016). Client islands are
 * interpreted in the browser, so their runtime ships there; the resolver, the embed sanitiser, the tree's schemas
 * (and zod), the type checker and the compilers must not. This follows every import a browser loads from the
 * islands' entries and the four renderers' island components, and holds them to a budget of what a visitor
 * downloads: their browser code with types and JSX stripped, minified and gzipped.
 */

const PACKAGES = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * The `exports` of the kit's packages, to resolve `@shadestack/<package>/<entry>`; core's as the client installs it
 * (SHADE's `shade/` in the workspace, decision 0016 point 12).
 */
function workspaceEntry(specifier: string): string | null {
  const [, name, sub] = /^@shadestack\/([a-z-]+)(\/.+)?$/.exec(specifier) ?? []
  if (!name) return null
  const folder = name === 'core' ? realpathSync(join(PACKAGES, 'client/node_modules/@shadestack/core')) : join(PACKAGES, name)
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { exports: Record<string, string | Record<string, string>> }
  const target = manifest.exports[sub ? `.${sub}` : '.']
  if (!target) throw new Error(`${specifier} is not exported`)
  return join(folder, typeof target === 'string' ? target : target.default!)
}

function file(base: string): string {
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  throw new Error(`No module at ${base}`)
}

/** The runtime imports of a module: static and dynamic, never `import type` or `export type`. */
function importsOf(source: string): string[] {
  const out: string[] = []
  const script = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  for (const match of script.matchAll(/(?:^|[\n;])\s*(import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g)) {
    if (!match[2]) out.push(match[3]!)
  }
  for (const match of script.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) if (!OWN_CHUNKS.has(match[1]!)) out.push(match[1]!)
  return out
}

/**
 * Loaded on their own, only on a page that needs them (as Astro loads the interactions in a script of their own): a
 * framework's `import()` of one starts a chunk that is checked as an entry of its own below, not counted in the islands' budget.
 */
const OWN_CHUNKS = new Set(['@shadestack/interactions/runtime', '@shadestack/render/server-islands', '@shadestack/client/account', '@shadestack/client/challenge', './account', './socket.ts'])

/** Every module a browser loads from `entries`, and the packages outside SHADE they import. */
function graph(entries: readonly string[]): { files: Map<string, string>, external: Set<string> } {
  const files = new Map<string, string>()
  const external = new Set<string>()
  const stack = entries.map(entry => resolve(PACKAGES, entry))
  while (stack.length) {
    const path = stack.pop()!
    if (files.has(path)) continue
    const source = readFileSync(path, 'utf8')
    // A `.svelte` or `.astro` component: what its scripts import (an Astro component's frontmatter runs on the server).
    const scripts = path.endsWith('.svelte') ? [...source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]!) : path.endsWith('.astro') ? [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]!) : [source]
    // What the browser runs of this file: a component's scripts, otherwise the source.
    files.set(path, scripts.join('\n'))
    for (const specifier of scripts.flatMap(importsOf)) {
      if (specifier.endsWith('.css')) continue
      if (specifier.startsWith('.')) stack.push(file(resolve(dirname(path), specifier)))
      else if (specifier.startsWith('@shadestack/')) stack.push(file(workspaceEntry(specifier)!))
      else external.add(specifier)
    }
  }
  return { files, external }
}

const NEVER_IN_THE_BROWSER = [
  'render/src/resolve.ts', 'render/src/sanitize.ts', 'render/src/tokenize.ts', 'render/src/index.ts', 'render/src/conformance',
  'tree/src/index.ts', 'tree/src/validate.ts', 'tree/src/nodes.ts', 'tree/src/values.ts',
  'expressions/src/index.ts', 'expressions/src/check.ts', 'expressions/src/compile.ts', 'expressions/src/formula.ts',
  'client/src/index.ts', 'shade/exports'
]

/**
 * What a visitor downloads for an entry, in bytes minified and gzipped. Comments and well-named parts cost nothing here,
 * so the code can stay readable. Each file is stripped of types and JSX and minified on its own, with no tree shaking, so
 * this can only overestimate what a bundler ships. On 26 November 2026 Next's entry, the largest, was about 27.3 KB (Nuxt's
 * about 27.2 KB), which leaves about 2.7 KB of room. Raising the budget needs a reason.
 */
const BUDGET = 30_000

/** The size a visitor downloads of `files`: each stripped of types and JSX, minified, joined and gzipped at level 9. */
async function downloadSize(files: Map<string, string>): Promise<number> {
  const parts: string[] = []
  for (const [path, code] of files) {
    // A component's scripts are TypeScript; `.tsx` keeps its JSX for the transform.
    const filename = /\.tsx?$/.test(path) ? path : `${path}.ts`
    const { code: js } = await transformWithOxc(code, filename)
    parts.push(minifySync(filename.replace(/\.tsx$/, '.js'), js).code)
  }
  return gzipSync(parts.join('\n'), { level: 9 }).length
}

describe('the client islands\' browser bundle (decision 0016)', () => {
  const entries = {
    'the islands\' runtime': ['render/src/island-entry.ts'],
    'the DOM runtime and widgets (Astro)': ['render/src/dom/index.ts', 'astro/src/tree/ShadeClientIsland.astro', 'astro/src/tree/ShadeTree.astro'],
    'Next\'s client island': ['next/src/island.tsx'],
    'Nuxt\'s components': ['nuxt/src/tree.ts'],
    'SvelteKit\'s components': ['sveltekit/src/ShadeTree.svelte', 'sveltekit/src/ShadeClientIsland.svelte'],
    // Its own chunk, loaded only on a page with interactions (`OWN_CHUNKS`); Astro's script loads the same.
    'the interactions\' runtime': ['interactions/src/runtime.ts', 'astro/src/tree/ShadeInteractions.astro'],
    // Its own chunk, loaded only on a static page with deferred server islands (Next, Nuxt, SvelteKit).
    'the deferred server islands\' loader': ['render/src/dom/server-islands.ts'],
    // Their own chunks, loaded only when an island calls a route, has an account step or listens to a socket.
    'the route calls\' client': ['client/src/account.ts'],
    'the proof-of-work solver': ['client/src/challenge.ts'],
    'the account action': ['render/src/account.ts'],
    // Its own chunk, loaded only when an island listens to a socket (decision 0014 point 15.6).
    'the sockets chunk': ['render/src/socket.ts']
  }

  for (const [name, from] of Object.entries(entries)) {
    it(`${name}: no resolver, sanitiser, schemas or compilers, within ${BUDGET / 1000} KB gzipped`, async () => {
      const { files, external } = graph(from)
      const paths = [...files.keys()].map(path => path.replaceAll('\\', '/'))
      for (const never of NEVER_IN_THE_BROWSER) expect(paths.filter(path => path.includes(`/${never}`)), never).toEqual([])
      // SvelteKit's own `$app/paths` (the base path) is the app's, not a package's.
      expect([...external].filter(name => !['react', 'vue', 'svelte', '$app/paths'].includes(name) && !name.startsWith('next/'))).toEqual([])
      expect(external.has('zod')).toBe(false)
      const size = await downloadSize(files)
      expect(size).toBeLessThan(BUDGET)
    })
  }
})
