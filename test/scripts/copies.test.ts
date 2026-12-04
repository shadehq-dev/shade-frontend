import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/*
 * The kit keeps some code that SHADE has too, each a copy because the repositories stand alone: the version ranges, the
 * release script's helpers, four scripts and the rule for which inline scripts the Content-Security-Policy hashes. Here
 * each copy is held to SHADE's file while both are checked out side by side (the SHADE workspace does that); otherwise
 * the test skips and says so. SHADE's `test/scripts/copies.test.ts` holds the same copies from its side.
 */

const root = resolve(import.meta.dirname, '../..')

/** The first of `candidates` (folders, from the kit's root) that exists, or null. */
function checkout(...candidates: string[]): string | null {
  return candidates.map(candidate => resolve(root, candidate)).find(existsSync) ?? null
}

const lf = (text: string) => text.replace(/\r\n?/g, '\n')
const read = (path: string) => lf(readFileSync(path, 'utf8'))

/** Each top-level function and constant of a file, as its code prints without comments, by name. */
function declarations(path: string): Map<string, string> {
  const kind = /\.[cm]?js$/.test(path) ? ts.ScriptKind.JS : ts.ScriptKind.TS
  const file = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true, kind)
  const printer = ts.createPrinter({ removeComments: true })
  const found = new Map<string, string>()
  for (const statement of file.statements) {
    const name = ts.isFunctionDeclaration(statement) ? statement.name?.text : ts.isVariableStatement(statement) ? statement.declarationList.declarations[0]?.name.getText(file) : undefined
    if (name) found.set(name, printer.printNode(ts.EmitHint.Unspecified, statement, file))
  }
  return found
}

/** What is wrong with `names` between two files: one missing from either, or written differently. */
function differences(ours: string, theirs: string, names: readonly string[]): string[] {
  const [mine, other] = [declarations(ours), declarations(theirs)]
  return names.flatMap((name) => {
    if (!mine.has(name)) return [`${name} is missing here`]
    if (!other.has(name)) return [`${name} is missing in the other copy`]
    return mine.get(name) === other.get(name) ? [] : [`${name} differs`]
  })
}

describe('the version ranges kept in SHADE', () => {
  const NAMES = ['VERSION', 'COMPARATOR', 'parse', 'compare', 'comparePrerelease', 'ceiling', 'matches', 'sets', 'isVersionRange', 'compareVersions', 'satisfiesVersion']

  it('are read the same by scripts/version-range.ts and SHADE\'s kernel/modules/compat.ts', ({ skip }) => {
    const shade = checkout('../shade')
    if (!shade) return skip('SHADE is not checked out next to the frontend kit')
    expect(differences(resolve(root, 'scripts/version-range.ts'), resolve(shade, 'shade/kernel/modules/compat.ts'), NAMES)).toEqual([])
  })
})

describe('the release script\'s helpers kept in SHADE', () => {
  // What is the same in both release scripts today: the helpers that read, stage and check a package. What differs on
  // purpose (which packages, the versions, the contract and adapter checks) is not listed.
  const SHARED = [
    'root', 'NPM_REGISTRY', 'readJson', 'posix', 'LICENCE', 'isApacheLicence', 'NOTICE_TITLE', 'allPackageFolders', 'licenceProblems',
    'workspacePackages', 'ownersOf', 'publishedOwner', 'codeOf', 'importedModules', 'referencesOf', 'EXTENSIONS', 'resolveRelative',
    'filesIn', 'isBuiltin', 'isFrameworkModule', 'packageName', 'closureOf', 'entryTargets', 'targetsOf', 'exportEntries', 'exportedAs',
    'exportTarget', 'INTERNAL_EXPORT', 'relativeSpecifier', 'stagePlans', 'stagedProblems', 'tarballPaths', 'tarballEntries', 'pnpm',
    'run', 'escape', 'rewritten', 'isTypeScript', 'builtPath', 'declarationPath', 'builtExports', 'builtBin', 'tsconfigFor',
    'linkModules', 'unlink', 'buildStaged', 'sourcePaths', 'bundlerOnly', 'nodeLoadProblems', 'tarballLicence', 'tarballProblems'
  ]

  it('are written the same in both scripts', ({ skip }) => {
    const shade = checkout('../shade')
    if (!shade) return skip('SHADE is not checked out next to the frontend kit')
    expect(differences(resolve(root, 'scripts/release-packages.mjs'), resolve(shade, 'scripts/release-packages.mjs'), SHARED)).toEqual([])
  })
})

describe('the release gates\' runner and licence rules kept in SHADE', () => {
  // The gates themselves and the report's title differ on purpose; the runner, the licence rules and the list of
  // allowed licences are the same.
  const SHARED = ['root', 'readJson', 'LICENCE_REVIEW', 'ALLOWED_LICENCES', 'escape', 'licenceAllowed', 'judgeLicences', 'installRoot', 'passed',
    'verdict', 'notRun', 'exited', 'node', 'chooseGates', 'runGates']

  it('are written the same in both scripts', ({ skip }) => {
    const shade = checkout('../shade')
    if (!shade) return skip('SHADE is not checked out next to the frontend kit')
    expect(differences(resolve(root, 'scripts/release-gates.mjs'), resolve(shade, 'scripts/release-gates.mjs'), SHARED)).toEqual([])
  })
})

describe('the scripts kept byte for byte in SHADE', () => {
  const FILES = ['e2e-lock.mjs', 'e2e-lock.d.mts', 'import-extensions.mjs', 'locked.mjs', 'locked.d.mts', 'test-workers.mjs', 'test-workers.d.mts', 'pnpm.mjs', 'pnpm.d.mts']

  for (const file of FILES) {
    it(`scripts/${file} is the same in both`, ({ skip }) => {
      const shade = checkout('../shade')
      if (!shade) return skip('SHADE is not checked out next to the frontend kit')
      expect(read(resolve(root, 'scripts', file))).toBe(read(resolve(shade, 'scripts', file)))
    })
  }
})

describe('the inline scripts the Content-Security-Policy hashes, as SHADE decides them for the admin', () => {
  /** The pattern that finds inline scripts and the pattern that leaves out data blocks, from the function that hashes them. */
  function rule(path: string, name: string) {
    const all = declarations(path)
    const skipped = /if \((\/.*\/i)\.test\(attributes\)\)\s*continue/.exec(all.get(name) ?? '')
    return { find: all.get('INLINE_SCRIPT'), skipped: skipped?.[1] }
  }

  it('are found and skipped by the same patterns as in SHADE\'s admin policy', ({ skip }) => {
    const shade = checkout('../shade')
    if (!shade) return skip('SHADE is not checked out next to the frontend kit')
    const ours = rule(resolve(root, 'packages/client/src/content-security.ts'), 'scriptHashes')
    const theirs = rule(resolve(shade, 'apps/api/src/http/csp.ts'), 'inlineScriptHashes')
    expect(ours.find).toBeDefined()
    expect(ours.skipped).toBeDefined()
    expect(ours).toEqual(theirs)
  })
})

describe('the live and kept code `@shadestack/render` keeps its own copy of', () => {
  // The client's entries are for the plugins' client packages; the islands' runtime cannot import them (the client has
  // `@shadestack/render` as a dev dependency), so it holds the same code, kept equal here.
  it('has the live updates and sockets as the client has them', () => {
    const names = ['listenForChanges', 'FIRST_RETRY_MS', 'MAX_RETRY_MS', 'MAX_RETRIES', 'FINAL', 'FIRST_WAIT_MS', 'MAX_WAIT_MS', 'MAX_ATTEMPTS', 'backoff', 'socketAddress', 'openSocket']
    expect(differences(resolve(root, 'packages/client/src/live.ts'), resolve(root, 'packages/render/src/live.ts'), names)).toEqual([])
  })

  it('has the kept state\'s keys, storage and event as the client has them', () => {
    const names = ['KEPT_EVENT', 'PREFIX', 'keptKey', 'keptStorage', 'readKept', 'writeKept', 'announceKept', 'isChange', 'listenKept']
    expect(differences(resolve(root, 'packages/client/src/kept.ts'), resolve(root, 'packages/render/src/kept.ts'), names)).toEqual([])
  })
})
