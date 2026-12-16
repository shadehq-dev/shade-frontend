import { describe, expect, it } from 'vitest'
import { attestationProblems, NPM_REGISTRY, publishedPackages, provenanceProblems } from '../../scripts/release-provenance.mjs'

/*
 * The provenance check (decision 0016 point 12): every package the kit publishes must carry a provenance
 * attestation on the registry (`dist.attestations`), so `npm audit signatures` verifies it; the release workflow
 * runs this after publishing and fails when one is missing.
 */

const metadata = (attestations?: unknown) => ({ versions: { '0.1.0-next.2': { dist: { integrity: 'sha512-…', ...(attestations === undefined ? {} : { attestations }) } } } })

describe('the provenance attestation of a published package', () => {
  it('passes a version with dist.attestations and fails one without, or not published', () => {
    expect(attestationProblems('@shadestack/client', '0.1.0-next.2', metadata({ url: 'https://…' }))).toEqual([])
    expect(attestationProblems('@shadestack/client', '0.1.0-next.2', metadata())).toEqual([
      '@shadestack/client@0.1.0-next.2 has no provenance attestation (dist.attestations): publish with provenance and npm audit signatures verifies it'
    ])
    expect(attestationProblems('@shadestack/client', '0.1.0-next.2', { versions: {} })).toEqual(['@shadestack/client@0.1.0-next.2 is not on the registry'])
  })

  it('reads each published package\'s metadata from the registry and reports the ones lacking provenance', async () => {
    const seen: string[] = []
    const get = async (url: string) => {
      seen.push(url)
      return url.endsWith('%2fclient') ? metadata({ url: 'https://…' }) : metadata()
    }
    const packages = [{ name: '@shadestack/client', version: '0.1.0-next.2' }, { name: '@shadestack/tree', version: '0.1.0-next.2' }]
    expect(await provenanceProblems(packages, { get })).toEqual([
      '@shadestack/tree@0.1.0-next.2 has no provenance attestation (dist.attestations): publish with provenance and npm audit signatures verifies it'
    ])
    expect(seen).toEqual([`${NPM_REGISTRY}@shadestack%2fclient`, `${NPM_REGISTRY}@shadestack%2ftree`])
  })

  it('reports a package whose metadata cannot be read, and lists the twelve packages the kit publishes', async () => {
    const get = async () => {
      throw new Error('network down')
    }
    expect(await provenanceProblems([{ name: '@shadestack/client', version: '0.1.0-next.2' }], { get })).toEqual([
      '@shadestack/client: its registry metadata could not be read (https://registry.npmjs.org/@shadestack%2fclient): network down'
    ])
    const packages = publishedPackages()
    expect(packages).toHaveLength(12)
    for (const each of packages) expect(each.version).toMatch(/^\d+\.\d+\.\d+/)
  })
})
