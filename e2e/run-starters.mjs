// The starters' browser tests (`pnpm test:e2e:starters [<starter>…]`): each starter with a spec in `starters/` runs in
// turn against its own run of SHADE's test instance (starters.config.ts takes its name as E2E_STARTER). Playwright's
// own arguments after `--` go to every run.
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const known = readdirSync(new URL('starters', import.meta.url)).filter(file => file.endsWith('.spec.ts')).map(file => file.slice(0, -'.spec.ts'.length)).sort()
const [names, rest] = (() => {
  const split = process.argv.slice(2).indexOf('--')
  const args = process.argv.slice(2)
  return split === -1 ? [args, []] : [args.slice(0, split), args.slice(split + 1)]
})()
const unknown = names.filter(name => !known.includes(name))
if (unknown.length) {
  console.error(`No browser tests for ${unknown.join(', ')}: give ${known.join(', ')}`)
  process.exit(1)
}
for (const name of names.length ? names : known) {
  console.info(`starters/${name}`)
  const { status } = spawnSync(process.execPath, ['node_modules/@shadestack/e2e/run.ts', 'test', '--config', 'starters.config.ts', ...rest], { cwd: here, stdio: 'inherit', env: { ...process.env, E2E_STARTER: name } })
  if (status !== 0) process.exit(status ?? 1)
}
