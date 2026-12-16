/** The file of licences reviewed by a person. */
export const LICENCE_REVIEW: string
/** The licences allowed without a review. */
export const ALLOWED_LICENCES: Set<string>
/** The names of the packages the kit publishes. */
export function publishedPackages(repo?: string): string[]
/** What the kit's changelog misses for a version: its section, and one that still says it is not released. */
export function changelogProblems(version: string, changelog: string): string[]
/** Whether an SPDX expression is allowed. */
export function licenceAllowed(expression: string, allowed?: Set<string>): boolean
export interface LicenceRow { name: string, version: string, licence: string }
/** The licence list as rows, and the rows neither allowed nor reviewed. */
export function judgeLicences(listed: Record<string, { name: string, versions?: string[], version?: string }[]>, reviewed?: Record<string, { licence?: string, reason?: string }>): { rows: LicenceRow[], failing: LicenceRow[] }
/** The folder whose node_modules holds the install. */
export function installRoot(repo?: string): string
export interface GateContext { repo: string, version: string, out: string }
export interface GateResult { status: 'passed' | 'failed' | 'not run', lines: string[] }
export interface Gate { name: string, checks: string, needs: string[], run: (ctx: GateContext) => GateResult }
/** The gates, in the order they run. */
export const GATES: Gate[]
/** The gates to run from --only and --skip. */
/** What stops the release train: a published kit package off the kit's version, or its changelog without the section. */
export function trainProblems(workspace: { folder: string, manifest: Record<string, unknown> }[], version: string, repo?: string): string[]
export function chooseGates(only?: string, skip?: string, gates?: Gate[]): { gate: Gate, run: boolean }[]
/** Runs the chosen gates, every one also after a failure. */
export function runGates(chosen: { gate: Gate, run: boolean }[], ctx: GateContext, log?: (line: string) => void): ({ name: string, checks: string, status: GateResult['status'] | 'skipped', lines: string[] })[]
/** The report of a run, and whether every gate that ran passed. */
export function report(results: { name: string, checks: string, status: string, lines: string[] }[], version: string): { text: string, ok: boolean }
