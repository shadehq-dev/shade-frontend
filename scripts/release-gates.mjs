// The release gates of the frontend kit (decision 0018 point 9 and decision 0016 point 12): the checks that must pass
// before the kit is released, as one command.
//
//   pnpm release:gates [--out <folder>] [--only <gate,…>] [--skip <gate,…>] [--list]
//
// Every gate runs, also after one fails, and the report at the end names each with what it found: passed, failed,
// could not run (a missing tool: it holds the release as a failure does), or skipped (left out by --only or --skip).
// Exit 0 when every gate that ran passed, 1 otherwise.
//
// SHADE's repository has the same command, with more gates (the SDK contract, the docs' pages, the advisory list, the
// image). The runner, the report and the licence rules here are copies of SHADE's, held to them by a parity test
// (`test/scripts/copies.test.ts`); the gates are the kit's own: the release train (every kit package on the kit's
// version, one commit) and the dist-tag (`next` until a v0.1.0 tag exists), the changelog, the licences of what
// the kit ships (the packages with a `publishConfig`), and gitleaks over the whole history.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { pnpm } from './pnpm.mjs'
import { distTagProblems, gitTags, ownVersionLine, workspacePackages } from './release-packages.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))

/** The licences reviewed by a person, for a package whose licence is not on the allowed list. */
export const LICENCE_REVIEW = 'licence-review.json'

/**
 * The licences allowed in what the kit ships under Apache-2.0 without a person's review: permissive licences, the public
 * domain dedications, the licences of data (caniuse's CC-BY-4.0) and MPL-2.0, whose copyleft covers only the files of
 * the package itself, which the kit ships unchanged.
 */
export const ALLOWED_LICENCES = new Set(['0BSD', 'Apache-2.0', 'BlueOak-1.0.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0', 'CC0-1.0', 'ISC',
  'MIT', 'MIT-0', 'MPL-2.0', 'Python-2.0', 'Unlicense', 'Zlib'])

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * What stops the release train: a published package on the kit's version line whose version is not the kit's —
 * the kit's packages move together, one version in one commit (decision 0012 point 7; the framework adapters
 * keep their own lines) — or whose CHANGELOG.md, when it has one, has no section for its version.
 */
export function trainProblems(workspace, version, repo = root) {
  const problems = []
  for (const each of workspace.filter(each => each.manifest.publishConfig)) {
    const expected = ownVersionLine(each.manifest) ? each.manifest.version : version
    if (!ownVersionLine(each.manifest) && each.manifest.version !== version) {
      problems.push(`${each.manifest.name} is ${each.manifest.version}; the train is ${version}, and every kit package moves with it (decision 0012 point 7)`)
    }
    const changelog = join(repo, each.folder, 'CHANGELOG.md')
    if (existsSync(changelog) && !new RegExp(`^## ${escape(expected)}(?![\\w.-])`, 'm').test(readFileSync(changelog, 'utf8'))) {
      problems.push(`${each.manifest.name}: its CHANGELOG.md has no section "## ${expected}"`)
    }
  }
  return problems
}

/** The packages the kit publishes: those with a `publishConfig`, by name. */
export function publishedPackages(repo = root) {
  const names = []
  for (const folder of readdirSync(join(repo, 'packages'), { withFileTypes: true })) {
    const file = join(repo, 'packages', folder.name, 'package.json')
    if (!folder.isDirectory() || !existsSync(file)) continue
    const manifest = readJson(file)
    if (manifest.publishConfig && manifest.name) names.push(manifest.name)
  }
  return names.sort()
}

/**
 * What the kit's CHANGELOG.md misses for `version`: its section (`## <version>`), and one that no longer says the
 * version is not released.
 */
export function changelogProblems(version, changelog) {
  const heading = new RegExp(`^## ${escape(version)}(?![\\w.-])(.*)$`, 'm').exec(changelog)
  if (!heading) return [`CHANGELOG.md has no section "## ${version}"`]
  const rest = changelog.slice(heading.index + heading[0].length)
  const next = rest.search(/^## /m)
  const section = next < 0 ? rest : rest.slice(0, next)
  if (/not released/i.test(heading[1]) || /^\s*Not released/i.test(section)) return [`CHANGELOG.md's section "## ${version}" still says it is not released: give it the release day`]
  return []
}

/** Whether an SPDX expression (`MIT`, `(MIT OR Apache-2.0)`, `Apache-2.0 AND LGPL-3.0-or-later`) is allowed. */
export function licenceAllowed(expression, allowed = ALLOWED_LICENCES) {
  let text = String(expression ?? '').trim()
  while (/^\(.*\)$/.test(text)) text = text.slice(1, -1).trim()
  if (/ OR /i.test(text)) return text.split(/ OR /i).some(part => licenceAllowed(part, allowed))
  if (/ AND /i.test(text)) return text.split(/ AND /i).every(part => licenceAllowed(part, allowed))
  return allowed.has(text)
}

/**
 * The licence list (`pnpm licenses list --prod --json`: licence → packages) as rows, and the rows whose licence is not
 * allowed and not reviewed (`licence-review.json`: name → `{ licence, reason, reviewed }`, the licence as listed). A
 * review holds only for the licence it names, so a package that changes its licence is checked again.
 */
export function judgeLicences(listed, reviewed = {}) {
  const rows = Object.entries(listed ?? {}).flatMap(([licence, packages]) => packages.flatMap(each =>
    (each.versions ?? [each.version]).map(version => ({ name: each.name, version, licence }))))
  rows.sort((a, b) => a.name.localeCompare(b.name) || String(a.version).localeCompare(String(b.version)))
  const failing = rows.filter(row => !licenceAllowed(row.licence) && !(reviewed[row.name]?.licence === row.licence && reviewed[row.name]?.reason))
  return { rows, failing }
}

/** The folder whose node_modules holds the install (the kit's own, or the SHADE workspace's around it). */
export function installRoot(repo = root) {
  for (let folder = repo; ; folder = dirname(folder)) {
    if (existsSync(join(folder, 'node_modules', '.pnpm'))) return folder
    if (dirname(folder) === folder) return repo
  }
}

const passed = () => ({ status: 'passed', lines: [] })
const verdict = problems => ({ status: problems.length ? 'failed' : 'passed', lines: problems })
const notRun = line => ({ status: 'not run', lines: [line] })

/** A command's exit as a gate's: 0 passed, 1 failed, anything else (or no start) could not run. */
function exited(result, what) {
  if (result.error) return notRun(`${what} could not start: ${result.error.message}`)
  if (result.status === 0) return passed()
  return result.status === 1 ? { status: 'failed', lines: [`${what} failed: its output is above`] } : notRun(`${what} could not run (exit ${result.status}): its output is above`)
}

const node = (script, args, cwd) => exited(spawnSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }), `node ${script} ${args.join(' ')}`.trim())

/** The gates, in the order they run. `needs` says what a gate uses beyond Node and the install: `docker`. */
export const GATES = [
  {
    name: 'train', checks: 'every kit package carries the kit\'s version — one release train — and its changelog has its section', needs: [],
    run: ctx => verdict(trainProblems(workspacePackages(ctx.repo), ctx.version, ctx.repo))
  },
  {
    name: 'dist-tag', checks: 'the dist-tag: everything stays on next until a v0.1.0 tag exists; latest only from a stable 0.1.0', needs: [],
    run: ctx => verdict(distTagProblems(ctx.version, gitTags(ctx.repo)))
  },
  {
    name: 'changelog', checks: 'CHANGELOG.md has the kit\'s section, dated', needs: [],
    run: ctx => verdict(changelogProblems(ctx.version, readFileSync(join(ctx.repo, 'CHANGELOG.md'), 'utf8')))
  },
  {
    name: 'licences', checks: 'every production dependency of what the kit ships has an allowed or reviewed licence; writes licences.json', needs: [],
    run: (ctx) => {
      const listed = pnpm(['licenses', 'list', '--prod', '--json', ...publishedPackages(ctx.repo).flatMap(name => ['--filter', name])], { cwd: installRoot(ctx.repo), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      let list
      try {
        list = JSON.parse(listed.stdout)
      } catch {
        return notRun(`pnpm licenses list could not run: ${(listed.stderr || listed.stdout || listed.error?.message || '').trim()}`)
      }
      const review = existsSync(join(ctx.repo, LICENCE_REVIEW)) ? readJson(join(ctx.repo, LICENCE_REVIEW)).packages ?? {} : {}
      const { rows, failing } = judgeLicences(list, review)
      mkdirSync(ctx.out, { recursive: true })
      writeFileSync(join(ctx.out, 'licences.json'), `${JSON.stringify(rows, null, 2)}\n`)
      const names = [...new Map(failing.map(row => [`${row.name} ${row.licence}`, row])).values()]
      return {
        status: failing.length ? 'failed' : 'passed',
        lines: [`${rows.length} packages listed in ${join(ctx.out, 'licences.json')}`,
          ...names.map(row => `${row.name}@${row.version}: ${row.licence}, not on the allowed list: review it and record why in ${LICENCE_REVIEW}, or replace the package`)]
      }
    }
  },
  { name: 'secrets', checks: 'gitleaks over the whole history (pnpm security:scan secrets)', needs: ['docker'], run: ctx => node('scripts/security-scan.mjs', ['secrets'], ctx.repo) }
]

/** The gates to run from `--only` and `--skip` (comma-separated names); throws on a name no gate has. */
export function chooseGates(only, skip, gates = GATES) {
  const names = list => (list ?? '').split(',').map(name => name.trim()).filter(Boolean)
  const known = new Set(gates.map(gate => gate.name))
  const unknown = [...names(only), ...names(skip)].filter(name => !known.has(name))
  if (unknown.length) throw new Error(`No gate ${unknown.join(', ')}: the gates are ${[...known].join(', ')}`)
  const picked = names(only)
  const left = new Set(names(skip))
  return gates.map(gate => ({ gate, run: (!picked.length || picked.includes(gate.name)) && !left.has(gate.name) }))
}

/** Runs the chosen gates, every one also after a failure; the results, in order. */
export function runGates(chosen, ctx, log = console.info) {
  const results = []
  for (const { gate, run } of chosen) {
    if (!run) {
      results.push({ name: gate.name, checks: gate.checks, status: 'skipped', lines: [] })
      continue
    }
    log(`\n── gate ${gate.name}: ${gate.checks}`)
    let result
    try {
      result = gate.run(ctx)
    } catch (error) {
      result = notRun(error instanceof Error ? error.message : String(error))
    }
    for (const line of result.lines) log(`   ${line}`)
    results.push({ name: gate.name, checks: gate.checks, ...result })
  }
  return results
}

/** The report of a run: one line per gate, the reasons under each that did not pass, and the verdict. */
export function report(results, version) {
  const width = Math.max(...results.map(result => result.name.length))
  const lines = [`Release gates for the frontend kit ${version}:`]
  for (const result of results) {
    lines.push(`  ${result.status.padEnd(9)} ${result.name.padEnd(width)}  ${result.checks}`)
    if (result.status === 'failed' || result.status === 'not run') for (const line of result.lines) lines.push(`  ${' '.repeat(9)} ${' '.repeat(width)}  - ${line}`)
  }
  const held = results.filter(result => result.status === 'failed' || result.status === 'not run')
  const skipped = results.filter(result => result.status === 'skipped')
  lines.push(held.length
    ? `\nNot ready to release: ${held.map(result => result.name).join(', ')} did not pass.`
    : `\nEvery gate that ran passed${skipped.length ? ` (skipped here: ${skipped.map(result => result.name).join(', ')})` : ''}.`)
  return { text: lines.join('\n'), ok: held.length === 0 }
}

function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, skip: { type: 'string' }, list: { type: 'boolean' } } })
  if (values.list) {
    for (const gate of GATES) console.log(`${gate.name.padEnd(12)} ${gate.checks}${gate.needs.length ? ` [needs ${gate.needs.join(', ')}]` : ''}`)
    return 0
  }
  const version = readJson(join(root, 'package.json')).version
  const ctx = { repo: root, version, out: resolve(values.out ?? join(tmpdir(), `shade-frontend-release-${version}`)) }
  const results = runGates(chooseGates(values.only, values.skip), ctx)
  const { text, ok } = report(results, version)
  console.info(`\n${text}`)
  return ok ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    process.exitCode = main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
