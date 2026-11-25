/** One problem found while checking untrusted input: where (a dotted path from the root) and what, in plain English. */
export interface CollectedIssue<Code extends string> {
  code: Code
  path: string
  message: string
  /** The message's translation key, for the admin; absent for a message with a value in it. */
  key?: string
}

/** A plain JSON object. */
export type Json = Record<string, unknown>

/** How much of a path, and of a key in a message, an issue repeats. */
const MAX_PATH_SHOWN = 200
const MAX_KEY_SHOWN = 40

export const shownKey = (key: string) => key.length > MAX_KEY_SHOWN ? `${key.slice(0, MAX_KEY_SHOWN)}…` : key
export const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
export const join = (path: string, key: string | number) => path ? `${path}.${key}` : String(key)

/** Control characters (C0, DEL, C1): never in a label or a CSS string. */
export const hasControl = (text: string) => [...text].some((character) => {
  const code = character.codePointAt(0)!
  return code < 0x20 || (code >= 0x7F && code <= 0x9F)
})

/**
 * Collects the issues of one check of untrusted input, listing at most `maxIssues`; the checker of each format
 * extends it with the checks of that format. `Code` must include `'too-large'`, the code of the closing issue.
 */
export class IssueCollector<Code extends string> {
  readonly issues: CollectedIssue<Code>[] = []
  /** Issues past `maxIssues`, counted but not listed. */
  dropped = 0

  private readonly maxIssues: number

  constructor(maxIssues: number) {
    this.maxIssues = maxIssues
  }

  add(code: Code, path: string, message: string): void {
    if (this.issues.length >= this.maxIssues) {
      this.dropped++
      return
    }
    this.issues.push({ code, path: path.length > MAX_PATH_SHOWN ? `${path.slice(0, MAX_PATH_SHOWN)}…` : path, message })
  }

  /** The issues, and one more saying how many were left out. */
  result(): CollectedIssue<Code | 'too-large'>[] {
    if (!this.dropped) return this.issues
    return [...this.issues, { code: 'too-large', path: '', message: `${this.dropped} more issues were left out; fix these first` }]
  }

  /** Whether `value` is an object with only `allowed` keys and every one of `required`. */
  shape(value: unknown, path: string, allowed: readonly string[], required: readonly string[] = []): value is Json {
    if (!isRecord(value)) {
      this.add('structure' as Code, path, 'Expected an object')
      return false
    }
    let ok = true
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) {
        this.add('structure' as Code, join(path, shownKey(key)), `Unknown key ${JSON.stringify(shownKey(key))}`)
        ok = false
      }
    }
    for (const key of required) {
      if (!Object.hasOwn(value, key) || value[key] === undefined) {
        this.add('structure' as Code, join(path, key), `Missing ${key}`)
        ok = false
      }
    }
    return ok
  }
}
