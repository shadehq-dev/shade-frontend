import type { AstroIntegration } from 'astro'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ModulePackageSite } from '@shadestack/core/schema'

interface ModuleSitesOptions {
  /** SHADE's address, e.g. `https://admin.example.com`. */
  apiUrl: string
  /** A read- or build-scope API token (`SHADE_API_TOKEN`). */
  token?: string
  /** Module folders in development mode (decision 0011, `SHADE_DEV_MODULES`): their site parts, used by `astro dev` only. */
  devModules?: readonly string[]
  /** For tests. */
  fetch?: typeof fetch
}

/** The module the site imports the modules' site parts from: `import { moduleSites } from 'virtual:shade/module-sites'`. */
export const MODULE_SITES_MODULE = 'virtual:shade/module-sites'

/** A path inside a package: relative, forward slashes, no `.` or `..` (as the API checked when it was installed). */
const SAFE_PATH = /^[A-Za-z0-9_@-][A-Za-z0-9._@-]*(\/[A-Za-z0-9_@-][A-Za-z0-9._@-]*)*$/

/**
 * The site parts of the server packages installed on SHADE: their `site/` and `shared/` sources. An API from before
 * these existed (404) has none.
 */
export async function fetchModuleSites(apiUrl: string, token: string | undefined, fetchFn: typeof fetch = fetch): Promise<ModulePackageSite[]> {
  const response = await fetchFn(`${apiUrl.replace(/\/+$/, '')}/api/v1/content/module-sites`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  if (response.status === 404) return []
  if (!response.ok) throw new Error(`SHADE answered ${response.status} for the modules' site parts (${apiUrl}); check SHADE_API_URL and SHADE_API_TOKEN`)
  return await response.json() as ModulePackageSite[]
}

/**
 * Writes each package's site part into `<dir>/<name>/` (emptied first, so a removed package leaves nothing) and
 * returns the entries to import: `<dir>/<name>/site/index.ts` of every package that has one.
 */
export function writeModuleSites(sites: readonly ModulePackageSite[], dir: string): { name: string, entry: string }[] {
  rmSync(dir, { recursive: true, force: true })
  const entries: { name: string, entry: string }[] = []
  for (const site of sites) {
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(site.name)) throw new Error(`Not a module name: ${site.name}`)
    for (const [path, contents] of Object.entries(site.files)) {
      if (!SAFE_PATH.test(path) || path.split('/').some(part => part === '.' || part === '..')) throw new Error(`The ${site.name} package has a file outside its folder: ${path}`)
      const file = join(dir, site.name, ...path.split('/'))
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, contents)
    }
    const entry = join(dir, site.name, 'site', 'index.ts')
    if (existsSync(entry)) entries.push({ name: site.name, entry })
  }
  return entries
}

/**
 * The virtual module: each module's `site/index.ts` may export `head`, an Astro component the layout renders in every
 * page's `<head>` while the module is on (decision 0012).
 */
export function moduleSitesModule(entries: readonly { name: string, entry: string }[]): string {
  const imports = entries.map((item, index) => `import * as site${index} from ${JSON.stringify(item.entry.split(sep).join('/'))}`)
  const list = entries.map((item, index) => `  { name: ${JSON.stringify(item.name)}, head: site${index}.head ?? null }`)
  return [...imports, 'export const moduleSites = [', list.join(',\n'), ']', ''].join('\n')
}

/**
 * The site parts of the server packages installed on SHADE (decision 0011, roadmap 15.3), compiled with the site: before the build their site parts are fetched from SHADE into `.shade/modules/` and offered to the site as
 * `virtual:shade/module-sites`. A build fails when SHADE can't say which there are; other commands go on without.
 */
export function moduleSites(options: ModuleSitesOptions): AstroIntegration {
  return {
    name: 'shade-module-sites',
    hooks: {
      'astro:config:setup': async ({ config, command, updateConfig, logger }) => {
        const dir = fileURLToPath(new URL('.shade/modules/', config.root))
        let entries: { name: string, entry: string }[] = []
        try {
          entries = writeModuleSites(await fetchModuleSites(options.apiUrl, options.token, options.fetch), dir)
        } catch (error) {
          if (command === 'build') throw error
          logger.warn(`No server packages' site parts: ${error instanceof Error ? error.message : String(error)}`)
        }
        if (command === 'dev') {
          for (const folder of options.devModules ?? []) {
            const entry = join(folder, 'site', 'index.ts')
            if (existsSync(entry)) entries.push({ name: basename(folder), entry })
          }
        }
        if (entries.length) logger.info(`Module site parts from: ${entries.map(item => item.name).join(', ')}`)
        const code = moduleSitesModule(entries)
        updateConfig({
          vite: {
            plugins: [{
              name: 'shade-module-sites',
              resolveId: id => (id === MODULE_SITES_MODULE ? `\0${MODULE_SITES_MODULE}` : undefined),
              load: id => (id === `\0${MODULE_SITES_MODULE}` ? code : undefined)
            }]
          }
        })
      }
    }
  }
}
