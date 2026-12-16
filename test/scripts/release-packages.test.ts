import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { afterAll, describe, expect, it } from 'vitest'
import { builtExports, builtPath, closureOf, distTag, distTagProblems, exportedAs, exportTarget, importedModules, kitVersion, LICENCE, licenceProblems, namingProblems, NPM_REGISTRY, packedProblems, publishSelection, releaseOptions, releasePackages, stagePlan, stagePlans, stagedProblems, tarballLicence, tarballPaths, tarballProblems, workspacePackages } from '../../scripts/release-packages.mjs'

/*
 * The release of the frontend kit (decisions 0012, 0016 point 12; `pnpm release:packages`). Publishing needs npm's
 * token, so what is tested is how a package is staged and checked: on a small repository of its own here, and on the
 * kit's own packages by the dry run (`pnpm release:packages --dry-run`).
 */

const repo = mkdtempSync(join(tmpdir(), 'kit-release-test-'))
afterAll(() => rmSync(repo, { recursive: true, force: true }))

function write(path: string, text: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

// A kit of its own: its version at the root, a base package with a helper, a package that reaches into it by relative
// paths and depends on SHADE's core (`@x/core`, outside this repository), and one that takes it as a sibling.
write('package.json', json({ name: 'kit', version: '0.4.0', private: true, license: 'Apache-2.0' }))
write('packages/tree/package.json', json({ name: '@x/tree', version: '0.4.0', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts', './canvas': './src/canvas.ts' }, publishConfig: { access: 'public' }, dependencies: { zod: '^4.0.0' }, devDependencies: { vitest: '^5.0.0' } }))
write('packages/tree/src/index.ts', 'import * as z from \'zod\'\nimport { helper } from \'./helper\'\n// import nothing from \'left-pad\'\nexport const tree = [helper, z]\n')
write('packages/tree/src/helper.ts', 'export const helper = \'import x from "not-a-module"\'\n')
write('packages/tree/src/canvas.ts', 'export const canvas = 1\n')
write('packages/tree/src/unused.ts', 'export const unused = 1\n')
write('packages/render/package.json', json({ name: '@x/render', version: '0.4.0', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts' }, publishConfig: { access: 'public' }, dependencies: { '@x/tree': 'workspace:*' } }))
write('packages/render/src/index.ts', 'export { tree } from \'@x/tree\'\n')
// What the client reaches besides the base package: a type file, a CLI that loads TypeScript, and a stylesheet it reads.
write('packages/client/package.json', json({ name: '@x/client', version: '0.4.0', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts', './render': './src/render.ts' }, bin: { 'x-kit': './bin/x.mjs' }, publishConfig: { access: 'public' }, dependencies: { '@x/core': 'workspace:^0.4.0', 'tsx': '^4.0.0' }, devDependencies: { 'left-pad': '^1.0.0' } }))
write('packages/client/src/index.ts', 'export { helper } from \'../../tree/src/helper\'\nexport { canvas } from \'../../tree/src/canvas\'\nexport { coreVersion } from \'@x/core\'\n')
write('packages/client/src/render.ts', 'export type { Thing } from \'./types\'\n')
write('packages/client/src/types.ts', 'export interface Thing { id: string }\n')
write('packages/client/bin/x.mjs', 'import { register } from \'tsx/esm/api\'\nregister()\nawait import(\'../src/cli.ts\')\n')
write('packages/client/src/cli.ts', 'import { readFileSync } from \'node:fs\'\nexport const theme = readFileSync(new URL(\'./theme.css\', import.meta.url), \'utf8\')\n')
write('packages/client/src/theme.css', ':root { color: red }\n')
write('packages/client/CHANGELOG.md', '# Changelog\n')
write('packages/unpublished/package.json', json({ name: '@x/unpublished', version: '0.0.1', private: true, exports: { '.': './index.ts' } }))
write('packages/unpublished/index.ts', 'export {}\n')

const rel = (file: string) => file.slice(repo.length + 1).replaceAll('\\', '/')
const published = (workspace: ReturnType<typeof workspacePackages>) => workspace.filter(each => each.manifest.publishConfig)

describe('staging a package to publish', () => {
  it('reads imports from the syntax tree, never from comments or strings', () => {
    const code = [
      'import a from \'./a\'',
      'export { b } from \'@x/b/sub\'',
      'const c = await import(\'c\')',
      '// import d from \'d\'',
      'const e = "import e from \'e\'"',
      '/** `import(\'f\')` */',
      'const g = `${await import(\'g\')}`',
      // A type's import, as a declaration file writes it.
      'export declare const h: import(\'h\').H'
    ].join('\n')
    expect(importedModules(code).sort()).toEqual(['./a', '@x/b/sub', 'c', 'g', 'h'])
  })

  it('publishes built JavaScript with its declarations, never TypeScript source (decision 0016)', () => {
    expect(['src/index.ts', 'src/tree.tsx', 'bin/cli.mts'].map(builtPath)).toEqual(['src/index.js', 'src/tree.js', 'bin/cli.mjs'])
    expect(builtExports({
      '.': './src/index.ts',
      './island': './src/island.tsx',
      './render.css': './src/render.css',
      './site/*': './src/site/*',
      './svelte': { svelte: './src/index.ts', default: './src/index.ts' },
      './internal/*': './*.ts'
    })).toEqual({
      '.': { types: './src/index.d.ts', default: './src/index.js' },
      './island': { types: './src/island.d.ts', default: './src/island.js' },
      './render.css': './src/render.css',
      './site/*': './src/site/*',
      './svelte': { svelte: { types: './src/index.d.ts', default: './src/index.js' }, default: { types: './src/index.d.ts', default: './src/index.js' } },
      './internal/*': { types: './*.d.ts', default: './*.js' }
    })
  })

  it('takes exactly the files its entry points reach, with the files they read beside them', () => {
    const { files, bare } = closureOf([join(repo, 'packages/client/src/render.ts'), join(repo, 'packages/client/bin/x.mjs')], repo)
    expect(files.map(rel)).toEqual([
      'packages/client/bin/x.mjs', 'packages/client/src/cli.ts', 'packages/client/src/render.ts', 'packages/client/src/theme.css', 'packages/client/src/types.ts'
    ])
    expect([...bare.keys()]).toEqual(['tsx'])
  })

  it('stages the client as its folder: the base package\'s files through its package at the kit\'s exact version, none of them in it', () => {
    const workspace = workspacePackages(repo)
    const client = stagePlan(workspace.find(each => each.manifest.name === '@x/client')!, workspace, '0.4.0', 'https://packages.example.org/', repo)
    expect(client.problems).toEqual([])
    // Its own files where they are; nothing of the base package, nothing copied in.
    expect(client.files.map(file => file.to).sort()).toEqual(['CHANGELOG.md', 'bin/x.mjs', 'src/cli.ts', 'src/index.ts', 'src/render.ts', 'src/theme.css', 'src/types.ts'])
    expect(client.files.some(file => file.from.replaceAll('\\', '/').includes('/packages/tree/'))).toBe(false)
    expect(client.copied).toEqual([])
    // The base package's files imported through it: by its exports where they give the file, else by its internal path.
    const rewrites = Object.fromEntries(client.files.filter(file => file.rewrites).map(file => [file.to, file.rewrites]))
    expect(rewrites).toEqual({
      'src/index.ts': [['../../tree/src/helper', '@x/tree/internal/src/helper'], ['../../tree/src/canvas', '@x/tree/canvas']]
    })
    expect(client.imports.map(({ specifier, provider, internal }) => ({ specifier, provider, internal }))).toEqual([
      { specifier: '@x/tree/internal/src/helper', provider: '@x/tree', internal: true },
      { specifier: '@x/tree/canvas', provider: '@x/tree', internal: false }
    ])
    // SHADE's core is outside this repository: `workspace:^0.4.0` is packed as its range, with no "no version" problem.
    expect(client.packageJson).toEqual({
      name: '@x/client',
      version: '0.4.0',
      license: 'Apache-2.0',
      type: 'module',
      exports: { '.': './src/index.ts', './render': './src/render.ts' },
      bin: { 'x-kit': './bin/x.mjs' },
      dependencies: { '@x/core': '^0.4.0', '@x/tree': '0.4.0', 'tsx': '^4.0.0' },
      publishConfig: { access: 'public', registry: 'https://packages.example.org/' }
    })
  })

  it('stages the base package with the files the client imports from it, given by its internal export, and finds nothing wrong with the pair', () => {
    const workspace = workspacePackages(repo)
    const plans = stagePlans(published(workspace), workspace, '0.4.0', undefined, repo)
    const tree = plans.get('@x/tree')!
    expect(tree.packageJson.exports).toEqual({ '.': './src/index.ts', './canvas': './src/canvas.ts', './internal/*': './*.ts' })
    expect(tree.files.map(file => file.to).sort()).toEqual(['src/canvas.ts', 'src/helper.ts', 'src/index.ts'])
    const client = plans.get('@x/client')!
    expect(packedProblems(client, client.files.map(file => file.to), plans, workspace, '0.4.0', repo)).toEqual([])
    expect(exportTarget(tree.packageJson.exports, './internal/src/helper')).toBe('./src/helper.ts')
    expect(exportedAs({ './site/*': './src/site/*', '.': './src/index.ts' }, 'src/site/Image.astro')).toBe('./site/Image.astro')
    expect(exportedAs({ './site/*': './src/site/*', '.': './src/index.ts' }, 'src/index.ts')).toBe('.')
    expect(exportedAs({ './site/*': './src/site/*' }, 'src/other.ts')).toBeNull()
  })

  it('refuses a client tarball that holds the base package\'s files, or doesn\'t depend on it at the kit\'s exact version, or imports what it doesn\'t give', () => {
    const workspace = workspacePackages(repo)
    const plans = stagePlans(published(workspace), workspace, '0.4.0', undefined, repo)
    const client = plans.get('@x/client')!
    // A mirror of the base package's files, as the client was staged before.
    const mirrored = { ...client, files: [...client.files, { from: join(repo, 'packages/tree/src/helper.ts'), to: 'tree/helper.ts' }, { from: join(repo, 'packages/tree/src/index.ts'), to: 'tree/index.ts' }] }
    expect(packedProblems(mirrored, mirrored.files.map(file => file.to), plans, workspace, '0.4.0', repo)).toEqual(['@x/client holds 2 files of @x/tree (tree/helper.ts, tree/index.ts): import them through @x/tree'])
    // Without the dependency, or with a range.
    const { '@x/tree': _tree, ...others } = client.packageJson.dependencies as Record<string, string>
    for (const dependencies of [others, { ...others, '@x/tree': '^0.4.0' }]) {
      const loose = { ...client, packageJson: { ...client.packageJson, dependencies } }
      const problems = packedProblems(loose, client.files.map(file => file.to), plans, workspace, '0.4.0', repo)
      expect(problems).toHaveLength(2)
      expect(problems[0]).toMatch(/^@x\/client imports @x\/tree\/internal\/src\/helper but depends on @x\/tree (not at all|\^0\.4\.0), not on the kit's version 0\.4\.0 exactly$/)
    }
    // A base package staged without the files the client imports.
    const bare = new Map(plans)
    bare.set('@x/tree', stagePlan(workspace.find(each => each.manifest.name === '@x/tree')!, workspace, '0.4.0', undefined, repo))
    expect(packedProblems(client, client.files.map(file => file.to), bare, workspace, '0.4.0', repo)).toEqual(['@x/client imports @x/tree/internal/src/helper, which @x/tree as published doesn\'t give'])
  })

  it('stages a package within its folder as it is, a sibling dependency at its version, and refuses what it does not declare', () => {
    const workspace = workspacePackages(repo)
    const tree = stagePlan(workspace.find(each => each.manifest.name === '@x/tree')!, workspace, '0.4.0', undefined, repo)
    expect(tree.copied).toEqual([])
    expect(tree.files.map(file => file.to).sort()).toEqual(['src/canvas.ts', 'src/helper.ts', 'src/index.ts'])
    expect(tree.packageJson.dependencies).toEqual({ zod: '^4.0.0' })

    // `workspace:*` is the sibling's version.
    const render = stagePlan(workspace.find(each => each.manifest.name === '@x/render')!, workspace, '0.4.0', undefined, repo)
    expect(render.packageJson.dependencies).toEqual({ '@x/tree': '0.4.0' })
    expect(render.problems).toEqual([])

    write('packages/render/src/index.ts', 'export { tree } from \'@x/tree\'\nexport const pad = async () => (await import(\'left-pad\')).default\n')
    const undeclared = stagePlan(workspace.find(each => each.manifest.name === '@x/render')!, workspace, '0.4.0', undefined, repo)
    expect(undeclared.problems).toEqual(['packages/render/src/index.ts imports left-pad, which @x/render does not depend on (only a devDependency, or none)'])
    write('packages/render/src/index.ts', 'export { tree } from \'@x/tree\'\n')
  })

  it('packs a dependency on a package outside the repository as its range, whatever the range is', () => {
    const workspace = workspacePackages(repo)
    write('packages/client/src/index.ts', 'export { tree } from \'@x/tree\'\nexport { coreVersion } from \'@x/core\'\n')
    const plan = (spec: string) => {
      write('packages/client/package.json', json({ name: '@x/client', version: '0.4.0', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts' }, publishConfig: { access: 'public' }, dependencies: { '@x/core': spec, '@x/tree': 'workspace:*' } }))
      return stagePlan(workspacePackages(repo).find(each => each.manifest.name === '@x/client')!, workspace, '0.4.0', undefined, repo)
    }
    expect(plan('workspace:^0.4.0').packageJson.dependencies).toEqual({ '@x/core': '^0.4.0', '@x/tree': '0.4.0' })
    expect(plan('workspace:~0.4.0').packageJson.dependencies).toMatchObject({ '@x/core': '~0.4.0' })
    expect(plan('^0.4.0').packageJson.dependencies).toMatchObject({ '@x/core': '^0.4.0' })
    expect(plan('workspace:^0.4.0').problems).toEqual([])
  })

  it('refuses a package that is not public, a version other than the kit’s, a dependency that is not published, and a staged import that leaves the package', () => {
    write('packages/client/package.json', json({ name: '@x/client', version: '0.3.9', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts' }, publishConfig: {}, dependencies: { '@x/tree': 'workspace:*', '@x/unpublished': 'workspace:*' } }))
    write('packages/client/src/index.ts', 'export { tree } from \'@x/tree\'\nexport * from \'@x/unpublished\'\n')
    const workspace = workspacePackages(repo)
    expect(stagePlan(workspace.find(each => each.manifest.name === '@x/client')!, workspace, '0.4.0', undefined, repo).problems).toEqual([
      '@x/client: its publishConfig says access undefined, not "public": sites and modules install it from npm',
      '@x/client is 0.3.9; the kit is 0.4.0, and its packages move with it',
      '@x/client depends on @x/unpublished, which is not published (no publishConfig)'
    ])
    const stage = join(repo, 'staged')
    mkdirSync(join(stage, 'src'), { recursive: true })
    writeFileSync(join(stage, 'src/index.ts'), 'export * from \'../../elsewhere\'\nimport \'undeclared\'\n')
    expect(stagedProblems(stage, { name: '@x/client', dependencies: { zod: 'workspace:*' } })).toEqual([
      '@x/client: src/index.ts imports ../../elsewhere, which is not in the package',
      '@x/client: src/index.ts imports undeclared, which it does not depend on',
      '@x/client: its package.json still says workspace:'
    ])
  })

  it('lists what a tarball holds', () => {
    const entry = (name: string, body: string) => {
      const header = Buffer.alloc(512)
      header.write(name, 0)
      header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124)
      header.write('0', 156)
      const data = Buffer.alloc(Math.ceil(body.length / 512) * 512)
      data.write(body)
      return [header, data]
    }
    const tarball = join(repo, 'test.tgz')
    writeFileSync(tarball, gzipSync(Buffer.concat([...entry('package/package.json', '{}'), ...entry('package/src/index.ts', 'x'.repeat(700)), Buffer.alloc(1024)])))
    expect(tarballPaths(tarball)).toEqual(['package/package.json', 'package/src/index.ts'])
  })

  it('publishes only to an https registry, npm’s public one unless another is given', () => {
    expect(() => releasePackages({ dryRun: false, registry: 'http://packages.example.org/', repo })).toThrow('must be an https:// address')
    expect(() => releasePackages({ dryRun: true, registry: 'http://packages.example.org/', repo })).toThrow('must be an https:// address')
  })

  it('reads the kit\'s version from the root package.json', () => {
    expect(kitVersion(repo)).toBe('0.4.0')
  })

  it('is a dry run unless told to publish, and bumps only when told to', () => {
    expect(releaseOptions([])).toEqual({ dryRun: true, registry: NPM_REGISTRY, adapters: [], bump: false })
    expect(releaseOptions(['--dry-run'])).toEqual({ dryRun: true, registry: NPM_REGISTRY, adapters: [], bump: false })
    expect(releaseOptions(['--registry', 'https://other.example.org/'])).toEqual({ dryRun: true, registry: 'https://other.example.org/', adapters: [], bump: false })
    expect(releaseOptions(['--publish'])).toEqual({ dryRun: false, registry: NPM_REGISTRY, adapters: [], bump: false })
    expect(releaseOptions(['--publish', '--adapter', 'next', '--adapter', '@shadestack/nuxt'])).toEqual({ dryRun: false, registry: NPM_REGISTRY, adapters: ['next', '@shadestack/nuxt'], bump: false })
    expect(releaseOptions(['--bump'])).toEqual({ dryRun: true, registry: NPM_REGISTRY, adapters: [], bump: true })
    expect(() => releaseOptions(['--publish', '--registry'])).toThrow('--registry needs an https:// address')
    expect(() => releaseOptions(['--publish', '--adapter'])).toThrow('--adapter needs an adapter\'s name')
    expect(() => releaseOptions(['--adapter', '--publish'])).toThrow('--adapter needs an adapter\'s name')
    expect(() => releaseOptions(['--publish', '--dry-run'])).toThrow('not both')
    expect(() => releaseOptions(['--pubish'])).toThrow('Unknown argument --pubish')
  })
})

describe('a framework adapter\'s own version line (decision 0012 point 7)', () => {
  const adapter = (fields: Record<string, unknown>) => json({ name: '@x/next', version: '2.3.0', versioning: 'own', license: 'Apache-2.0', private: true, type: 'module', exports: { '.': './src/index.ts' }, publishConfig: { access: 'public' }, peerDependencies: { '@x/tree': '^0.4.0', 'fw': '^1.0.0' }, devDependencies: { '@x/tree': 'workspace:*' }, ...fields })
  const plan = (version = '0.4.0') => {
    const workspace = workspacePackages(repo)
    return stagePlan(workspace.find(each => each.manifest.name === '@x/next')!, workspace, version, undefined, repo)
  }
  write('packages/next/src/index.ts', 'export { tree } from \'@x/tree\'\nexport const framework = () => import(\'fw\')\n')

  it('stages an adapter at its own version, with the kit\'s packages as peers in the range it supports', () => {
    write('packages/next/package.json', adapter({}))
    write('packages/next/CHANGELOG.md', '# @x/next\n\n## 2.3.0\n\n- For fw 1.\n\n## 2.2.0\n')
    const staged = plan()
    expect(staged.problems).toEqual([])
    expect(staged.packageJson).toMatchObject({ version: '2.3.0', dependencies: {}, peerDependencies: { '@x/tree': '^0.4.0', 'fw': '^1.0.0' } })
    expect(staged.packageJson).not.toHaveProperty('versioning')
    expect(staged.files.map(file => file.to)).toEqual(['src/index.ts', 'CHANGELOG.md'])
  })

  it('refuses an adapter that depends on the kit\'s packages, gives them different ranges, leaves out the kit\'s version, or has no changelog section for its version', () => {
    write('packages/next/package.json', adapter({ version: '2.4.0', dependencies: { '@x/tree': 'workspace:*' }, peerDependencies: { fw: '^1.0.0' } }))
    expect(plan().problems).toEqual([
      '@x/next depends on @x/tree; an adapter takes the kit\'s packages as peers, with the kit versions it supports',
      '@x/next: no peer on the kit\'s packages says which kit versions it supports',
      '@x/next: its CHANGELOG.md has no section for 2.4.0 (## 2.4.0)'
    ])
    write('packages/next/package.json', adapter({ peerDependencies: { '@x/tree': '^0.3.0', '@x/render': '^0.4.0', 'fw': '^1.0.0' } }))
    expect(plan().problems).toEqual([
      '@x/next: its peers on the kit\'s packages have different ranges (@x/tree ^0.3.0, @x/render ^0.4.0); give them one',
      '@x/next supports the kit ^0.3.0, which leaves out the kit\'s 0.4.0: release it with a range that holds 0.4.0'
    ])
    write('packages/next/package.json', adapter({ version: 'next', peerDependencies: { '@x/tree': 'latest', 'fw': '^1.0.0' } }))
    rmSync(join(repo, 'packages/next/CHANGELOG.md'))
    expect(plan().problems).toEqual([
      '@x/next: its version "next" is no version',
      '@x/next: "latest" is no range of kit versions',
      '@x/next: it has no CHANGELOG.md'
    ])
  })

  it('holds the peers against the kit\'s version, never the adapter\'s own', () => {
    write('packages/next/package.json', adapter({}))
    write('packages/next/CHANGELOG.md', '## 2.3.0\n')
    // The adapter is 2.3.0 and its peers say ^0.4.0: the range holds the kit's 0.4.0, and needn't hold 2.3.0.
    expect(plan('0.4.0').problems).toEqual([])
    expect(plan('0.5.0').problems).toEqual(['@x/next supports the kit ^0.4.0, which leaves out the kit\'s 0.5.0: release it with a range that holds 0.5.0'])
  })

  it('publishes the kit\'s packages together, and an adapter only alone', () => {
    const manifests = [{ name: '@x/tree' }, { name: '@x/client' }, { name: '@x/next', versioning: 'own' }, { name: '@x/nuxt', versioning: 'own' }]
    expect(publishSelection(manifests)).toEqual(['@x/tree', '@x/client'])
    expect(publishSelection(manifests, ['next', '@x/nuxt', 'next'])).toEqual(['@x/next', '@x/nuxt'])
    expect(() => publishSelection(manifests, ['tree'])).toThrow('tree is no framework adapter (@x/next, @x/nuxt)')
  })
})

describe('the npm dist-tag', () => {
  it('publishes stable versions from 0.1.0 as latest, and everything before 0.1.0 as next', () => {
    expect(distTag('0.1.0')).toBe('latest')
    expect(distTag('1.2.3')).toBe('latest')
    expect(distTag('0.0.9')).toBe('next')
    expect(distTag('0.1.0-next.0')).toBe('next')
    expect(distTag('0.1.0-rc.1')).toBe('next')
  })

  it('refuses latest before a v0.1.0 tag exists', () => {
    expect(distTagProblems('0.1.0', ['v0.1.0'])).toEqual([])
    expect(distTagProblems('0.1.0', ['v0.0.9'])).toEqual(['0.1.0 would publish under the latest tag, but there is no v0.1.0 tag yet: everything stays on next until 0.1.0'])
    expect(distTagProblems('0.1.0-next.2', [])).toEqual([])
  })
})

describe('the naming verdict (decision 0016, old 0074)', () => {
  it('refuses a package whose name or description says "plugin"', () => {
    expect(namingProblems({ name: '@x/shade-plugin', description: 'A plugin for x' })).toEqual([
      '@x/shade-plugin: its name says "plugin"; SHADE\'s packages are modules, and no package name or description says plugin (decision 0016, old 0074)',
      '@x/shade-plugin: its description says "plugin"; SHADE\'s packages are modules, and no package name or description says plugin (decision 0016, old 0074)'
    ])
    expect(namingProblems({ name: '@x/tree', description: 'The tree of a page' })).toEqual([])
  })

  it('holds for every package the kit publishes', () => {
    const real = resolve(import.meta.dirname, '../..')
    for (const each of workspacePackages(real).filter(each => each.manifest.publishConfig)) expect(namingProblems(each.manifest)).toEqual([])
  })
})

describe('licences (decision 0016)', () => {
  const kitRepo = fileURLToPath(new URL('../..', import.meta.url))
  // A workspace of its own: the root and two packages.
  const licensed = mkdtempSync(join(tmpdir(), 'kit-licence-test-'))
  afterAll(() => rmSync(licensed, { recursive: true, force: true }))
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(licensed, path)), { recursive: true })
    writeFileSync(join(licensed, path), text)
  }
  const apache = '                                 Apache License\n                           Version 2.0, January 2004\n                        http://www.apache.org/licenses/\n'
  const setUp = () => {
    rmSync(licensed, { recursive: true, force: true })
    put('pnpm-workspace.yaml', 'packages:\n  - packages/*\n\nonlyBuiltDependencies:\n  - esbuild\n')
    put('package.json', json({ name: 'x', license: 'Apache-2.0' }))
    put('LICENSE', apache.replace(/\n/g, '\r\n'))
    put('NOTICE', 'SHADE\nCopyright 2026 RG Digital (rg-digital.dev)\n')
    put('packages/client/package.json', json({ name: '@x/client', license: 'Apache-2.0' }))
    put('packages/tree/package.json', json({ name: '@x/tree', license: 'Apache-2.0' }))
  }

  it('finds every package Apache-2.0 under the repository\'s LICENSE and NOTICE, and refuses another field or file', () => {
    setUp()
    expect(licenceProblems(licensed)).toEqual([])
    put('packages/client/package.json', json({ name: '@x/client', license: 'MIT' }))
    put('packages/tree/package.json', json({ name: '@x/tree' }))
    put('packages/tree/LICENSE.md', 'MIT License\n')
    expect(licenceProblems(licensed)).toEqual([
      '@x/client (packages/client): its package.json says license "MIT", not Apache-2.0',
      '@x/tree (packages/tree): its package.json says license undefined, not Apache-2.0',
      '@x/tree (packages/tree): it has its own LICENSE.md; packages carry the repository\'s LICENSE and NOTICE'
    ])
    setUp()
    put('LICENSE', 'MIT License\n')
    rmSync(join(licensed, 'NOTICE'))
    expect(licenceProblems(licensed)).toEqual(['LICENSE is not the Apache License 2.0', 'There is no NOTICE at the root'])
    setUp()
    put('NOTICE', 'Another project\n')
    expect(licenceProblems(licensed)).toEqual(['NOTICE does not start with SHADE'])
  })

  it('holds for the kit\'s own packages', () => {
    expect(licenceProblems(kitRepo)).toEqual([])
  })

  // The kit's own packages are packed, checked this way and loaded on plain Node by the release check
  // (`pnpm release:packages --dry-run`, and before every `--publish`), not here: packing them all takes over a minute.
  it('refuses a tarball without LICENSE and NOTICE, with another licence, or with TypeScript source', () => {
    const packed = (files: Record<string, string>) => new Map(Object.entries(files).map(([path, text]) => [`package/${path}`, text]))
    const good = { 'package.json': json({ name: '@x/client', license: LICENCE }), 'LICENSE': apache, 'NOTICE': 'SHADE\nCopyright\n', 'index.js': '', 'index.d.ts': '' }
    expect(tarballLicence(packed(good))).toEqual({ field: LICENCE, file: LICENCE, notice: true })
    expect(tarballProblems('@x/client', packed(good))).toEqual([])
    const { LICENSE: _licence, NOTICE: _notice, ...bare } = good
    expect(tarballProblems('@x/client', packed({ ...bare, 'package.json': json({ name: '@x/client', license: 'MIT' }) }))).toEqual([
      '@x/client: packed with license MIT, LICENSE missing or not the Apache License and no NOTICE of SHADE\'s, not Apache-2.0 with both (decision 0005)'
    ])
    expect(tarballProblems('@x/client', packed({ ...good, 'src/index.ts': '', 'cli.mts': '' }))).toEqual([
      '@x/client: packed with TypeScript source (src/index.ts, cli.mts), not built JavaScript (decision 0005)'
    ])
  })
})

describe('staging odd packages: imports that do not resolve, files copied in, peers and missing fields', () => {
  const folders: string[] = []
  afterAll(() => folders.forEach(folder => rmSync(folder, { recursive: true, force: true })))

  const own = { name: '@x/a', version: '1.0.0', license: 'Apache-2.0', type: 'module', exports: { '.': './src/index.ts' }, publishConfig: { access: 'public' } }
  const other = { name: '@x/b', version: '1.0.0', license: 'Apache-2.0', type: 'module', exports: { '.': './src/index.ts' }, publishConfig: { access: 'public' } }

  /** A repository of its own holding `files` and the package `@x/a` (its manifest from `own`, changed by `manifest`), staged as its folder. */
  function stage(files: Record<string, string>, manifest: Record<string, unknown> = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'stage-plan-test-'))
    folders.push(dir)
    const put = (path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
    put('package.json', json({ name: 'root', version: '1.0.0', private: true, license: 'Apache-2.0' }))
    put('packages/a/package.json', json({ ...own, ...manifest }))
    for (const [path, text] of Object.entries(files)) put(path, text)
    const workspace = workspacePackages(dir)
    return stagePlan(workspace.find(each => each.manifest.name === '@x/a')!, workspace, '1.0.0', undefined, dir)
  }
  const siblingB = { 'packages/b/package.json': json(other), 'packages/b/src/index.ts': 'export {}\n' }

  interface Case {
    name: string
    files: Record<string, string>
    manifest?: Record<string, unknown>
    check: (plan: ReturnType<typeof stagePlan>) => void
  }

  const cases: Case[] = [
    {
      name: 'leaves a file read by URL that is not there as it is',
      files: { 'packages/a/src/index.ts': 'export const missing = new URL(\'./missing.css\', import.meta.url)\n' },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.files.map(file => [file.to, file.rewrites])).toEqual([['src/index.ts', undefined]])
      }
    },
    {
      name: 'follows a .js specifier to the .ts file it stands for, and leaves it as written',
      files: { 'packages/a/src/index.ts': 'export { helper } from \'./helper.js\'\n', 'packages/a/src/helper.ts': 'export const helper = 1\n' },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.files.map(file => [file.to, file.rewrites])).toEqual([['src/helper.ts', undefined], ['src/index.ts', undefined]])
      }
    },
    {
      name: 'refuses a file of another package that is not TypeScript and that its exports don\'t give',
      files: { ...siblingB, 'packages/b/src/legacy.mjs': 'export const legacy = 1\n', 'packages/a/src/index.ts': 'import \'../../b/src/legacy.mjs\'\n' },
      check: (plan) => {
        expect(plan.problems).toEqual(['packages/a/src/index.ts imports ../../b/src/legacy.mjs, a file of @x/b that its exports don\'t give: export it there'])
        expect(plan.imports).toEqual([])
      }
    },
    {
      name: 'copies in a file of no package at its repository path, rewriting the import to it',
      files: { 'shared/util.ts': 'export const util = 1\n', 'packages/a/src/index.ts': 'export { util } from \'../../../shared/util\'\n' },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.copied).toEqual(['shared/util.ts'])
        expect(plan.files.map(file => [file.to, file.rewrites])).toEqual([['src/index.ts', [['../../../shared/util', '../shared/util']]], ['shared/util.ts', undefined]])
      }
    },
    {
      name: 'refuses a copied-in file that would land where one of its own files is',
      files: { 'src/x.ts': 'export const x = 1\n', 'packages/a/src/x.ts': 'export const own = 1\n', 'packages/a/src/index.ts': 'import \'../../../src/x\'\nimport \'./x\'\n' },
      check: (plan) => {
        expect(plan.problems).toEqual(['@x/a: src/x.ts would be staged at src/x.ts, which the package has already'])
        expect(plan.copied).toEqual(['src/x.ts'])
      }
    },
    {
      name: 'takes no dependency on the package itself',
      files: { 'packages/a/src/index.ts': 'export * from \'@x/a/other\'\n' },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.packageJson.dependencies).toEqual({})
      }
    },
    {
      name: 'keeps a peer dependency with its range, and whether it is optional',
      files: { 'packages/a/src/index.ts': 'import \'react\'\nimport \'vue\'\n' },
      manifest: { peerDependencies: { react: '^19.0.0', vue: '^3.0.0' }, peerDependenciesMeta: { react: { optional: true } } },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.packageJson.dependencies).toEqual({})
        expect(plan.packageJson.peerDependencies).toEqual({ react: '^19.0.0', vue: '^3.0.0' })
        expect(plan.packageJson.peerDependenciesMeta).toEqual({ react: { optional: true } })
      }
    },
    {
      name: 'passes on the description and type it has, and gives a package without exports an empty list',
      files: {},
      manifest: { description: 'A package', type: 'commonjs', exports: undefined },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.packageJson).toMatchObject({ description: 'A package', type: 'commonjs', exports: {} })
      }
    },
    {
      name: 'makes a package without a type a module',
      files: { 'packages/a/src/index.ts': 'export {}\n' },
      manifest: { type: undefined },
      check: (plan) => {
        expect(plan.packageJson.type).toBe('module')
      }
    },
    {
      name: 'stages the files of a folder read by URL, and leaves the specifier as written',
      files: { 'packages/a/src/index.ts': 'export const folder = new URL(\'./assets\', import.meta.url)\n', 'packages/a/src/assets/logo.txt': 'text\n' },
      check: (plan) => {
        expect(plan.problems).toEqual([])
        expect(plan.files.map(file => [file.to, file.rewrites])).toEqual([['src/assets/logo.txt', undefined], ['src/index.ts', undefined]])
      }
    },
    {
      name: 'refuses a package without a licence',
      files: { 'packages/a/src/index.ts': 'export {}\n' },
      manifest: { license: undefined },
      check: (plan) => {
        expect(plan.problems).toEqual(['@x/a: its package.json has no license'])
      }
    },
    {
      name: 'refuses a dependency on a workspace package that has no version',
      files: { 'packages/a/src/index.ts': 'import \'ghost\'\n' },
      manifest: { dependencies: { ghost: 'workspace:*' } },
      check: (plan) => {
        expect(plan.problems).toEqual(['@x/a: no version for ghost'])
      }
    }
  ]

  it.each(cases)('$name', ({ files, manifest, check }) => {
    check(stage(files, manifest))
  })
})
