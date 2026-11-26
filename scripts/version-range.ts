/*
 * Version ranges as npm writes them, without a dependency: `^1.2.0`, `~1.2.0`, `1.2.3`, comparisons
 * (`>=1.2.0 <2.0.0`), alternatives (`^1.0.0 || ^2.0.0`) and `*`. A pre-release comes before its release, as in npm.
 * The release script reads the adapters' ranges of kit versions with it, and the framework matrix orders versions. It
 * is the part of SHADE's `shade/kernel/plugins/compat.ts` these scripts need, copied so this repository runs them
 * without SHADE's source (decision 0016 point 12).
 */

type Version = [number, number, number, string?]

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/
const COMPARATOR = /^(\^|~|>=|<=|>|<|=)?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

function parse(version: string): Version | null {
  const match = VERSION.exec(version)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3]), match[4]] : null
}

function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number)
  return comparePrerelease(a[3], b[3])
}

/** No pre-release comes after any: `1.2.0` > `1.2.0-rc.1` > `1.2.0-beta.2` > `1.2.0-beta.1`; numbers by value. */
function comparePrerelease(a: string | undefined, b: string | undefined): number {
  if (a === b) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  const [x, y] = [a.split('.'), b.split('.')]
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    const [m, n] = [/^\d+$/.test(x[i]!), /^\d+$/.test(y[i]!)]
    if (m && n) return Number(x[i]) - Number(y[i])
    if (m !== n) return m ? -1 : 1
    return x[i]! < y[i]! ? -1 : 1
  }
  return x.length - y.length
}

/** The lowest version a caret or tilde range no longer allows (its pre-releases neither: `^1.2.0` stops before 2.0.0-beta). */
function ceiling(operator: '^' | '~', [major, minor, patch]: Version): Version {
  if (operator === '~') return [major, minor + 1, 0, '0']
  if (major > 0) return [major + 1, 0, 0, '0']
  if (minor > 0) return [0, minor + 1, 0, '0']
  return [0, 0, patch + 1, '0']
}

function matches(version: Version, comparator: string): boolean {
  if (comparator === '*') return true
  const [, operator = '=', bound] = COMPARATOR.exec(comparator)!
  const target = parse(bound!)!
  const order = compare(version, target)
  switch (operator) {
    case '^':
    case '~': return order >= 0 && compare(version, ceiling(operator, target)) < 0
    case '>=': return order >= 0
    case '>': return order > 0
    case '<=': return order <= 0
    case '<': return order < 0
    default: return order === 0
  }
}

const sets = (range: string) => range.split('||').map(set => set.trim().split(/\s+/))

/** Whether `range` is one of the forms above. */
export function isVersionRange(range: string): boolean {
  if (!range.trim()) return false
  return sets(range).every(set => set.every(part => part === '*' || COMPARATOR.test(part)))
}

/** How two versions order, as npm orders them (negative when `a` comes first). Throws for one that is no version. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parse(a), parse(b)]
  if (!x || !y) throw new Error(`Not a version: ${x ? b : a}`)
  return compare(x, y)
}

/** Whether `version` (a kit version) lies in `range` (an adapter's peer range). False for a range `isVersionRange` refuses. */
export function satisfiesVersion(version: string, range: string): boolean {
  const parsed = parse(version)
  if (!parsed || !isVersionRange(range)) return false
  return sets(range).some(set => set.every(part => matches(parsed, part)))
}
