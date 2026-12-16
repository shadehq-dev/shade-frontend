import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { changelogProblems, chooseGates, GATES, judgeLicences, licenceAllowed, publishedPackages, report, runGates, trainProblems } from '../../scripts/release-gates.mjs'

/*
 * The kit's release gates (`pnpm release:gates`): the gates written for the kit, each passing and failing, and the
 * runner. The scans and the packages check are tested where those live.
 */

describe('the changelog gate', () => {
  it('passes a dated section and fails a missing one or one that is not released', () => {
    expect(changelogProblems('0.1.0', '# Kit\n\n## 0.1.0 (1 December 2026)\n\n- Works with SHADE `^0.1.0`.\n')).toEqual([])
    expect(changelogProblems('0.1.0', '# Kit\n\n## 0.2.0\n\n- A.\n')).toEqual(['CHANGELOG.md has no section "## 0.1.0"'])
    expect(changelogProblems('0.1.0', '# Kit\n\n## 0.1.0\n\nNot released yet.\n\n- A.\n\n## 0.0.1\n\n- B.\n')).toHaveLength(1)
    expect(changelogProblems('0.1.0', '# Kit\n\n## 0.1.0 (not released)\n\n- A.\n')).toHaveLength(1)
    // Another section's "not released" does not count.
    expect(changelogProblems('0.1.0', '## 0.2.0\n\nNot released yet.\n\n## 0.1.0 (1 December 2026)\n\n- A.\n')).toEqual([])
  })
})

describe('the licence gate', () => {
  it('reads an SPDX expression and fails a licence neither allowed nor reviewed for that licence', () => {
    for (const licence of ['MIT', '(MIT OR WTFPL)', 'MIT AND ISC']) expect(licenceAllowed(licence), licence).toBe(true)
    for (const licence of ['GPL-3.0', 'Apache-2.0 AND LGPL-3.0-or-later', 'Unknown', '']) expect(licenceAllowed(licence), licence).toBe(false)
    const listed = { MIT: [{ name: 'b', versions: ['1.0.0'] }], Unknown: [{ name: 'a', versions: ['0.1.0'] }, { name: 'c', versions: ['3.0.0'] }] }
    const { rows, failing } = judgeLicences(listed, { c: { licence: 'Unknown', reason: 'MIT in its repository' } })
    expect(rows.map(row => row.name)).toEqual(['a', 'b', 'c'])
    expect(failing.map(row => row.name)).toEqual(['a'])
  })

  it('checks the packages the kit publishes', () => {
    const names = publishedPackages()
    expect(names).toContain('@shadestack/client')
    expect(names).not.toContain('@shadestack/frontend-e2e')
  })
})

describe('running the gates', () => {
  const gate = (name: string, status: 'passed' | 'failed' | 'not run', lines: string[] = []) => ({ name, checks: `checks ${name}`, needs: [], run: () => ({ status, lines }) })
  const ctx = { repo: '.', version: '0.1.0', out: '.' }

  it('runs every gate, also after one fails, and names each that held the release', () => {
    const gates = [gate('one', 'failed', ['broken']), gate('two', 'passed'), { ...gate('three', 'passed'), run: () => {
      throw new Error('boom')
    } }]
    const results = runGates(chooseGates(undefined, undefined, gates), ctx, () => {})
    expect(results.map(result => result.status)).toEqual(['failed', 'passed', 'not run'])
    const { text, ok } = report(results, '0.1.0')
    expect(ok).toBe(false)
    expect(text).toContain('Not ready to release: one, three did not pass.')
    expect(text).toContain('- boom')
  })

  it('skips what --skip names, refuses a name no gate has, and has the changelog, licences and secrets gates', () => {
    expect(chooseGates(undefined, 'two', [gate('one', 'passed'), gate('two', 'passed')]).map(item => item.run)).toEqual([true, false])
    expect(() => chooseGates('nope')).toThrow(/No gate nope/)
    expect(GATES.map(item => item.name)).toEqual(['train', 'dist-tag', 'changelog', 'licences', 'secrets'])
  })
})

describe('the release-train gate (decision 0012 point 7)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-train-test-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
  }

  it('passes when every kit package carries the kit version, adapters their own, each changelog with its section', () => {
    put('packages/client/package.json', JSON.stringify({ name: '@x/client', version: '0.4.0', publishConfig: {} }))
    put('packages/next/package.json', JSON.stringify({ name: '@x/next', version: '0.1.0-next.0', versioning: 'own', publishConfig: {} }))
    put('packages/next/CHANGELOG.md', '## 0.1.0-next.0\n')
    const workspace = [
      { folder: 'packages/client', manifest: { name: '@x/client', version: '0.4.0', publishConfig: {} } },
      { folder: 'packages/next', manifest: { name: '@x/next', version: '0.1.0-next.0', versioning: 'own', publishConfig: {} } }
    ]
    expect(trainProblems(workspace, '0.4.0', dir)).toEqual([])
  })

  it('fails a kit package at another version, and an adapter changelog without its version', () => {
    put('packages/client/package.json', JSON.stringify({ name: '@x/client', version: '0.3.9', publishConfig: {} }))
    put('packages/next/CHANGELOG.md', '## 0.1.0-next.1\n')
    const workspace = [
      { folder: 'packages/client', manifest: { name: '@x/client', version: '0.3.9', publishConfig: {} } },
      { folder: 'packages/next', manifest: { name: '@x/next', version: '0.1.0-next.0', versioning: 'own', publishConfig: {} } }
    ]
    expect(trainProblems(workspace, '0.4.0', dir)).toEqual([
      '@x/client is 0.3.9; the train is 0.4.0, and every kit package moves with it (decision 0012 point 7)',
      '@x/next: its CHANGELOG.md has no section "## 0.1.0-next.0"'
    ])
  })
})
