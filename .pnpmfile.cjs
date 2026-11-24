// pnpm's hooks for shade-frontend (pnpm loads this file only for this repository's own workspace, pnpm-workspace.yaml;
// never for the SHADE workspace's install at its root). When this checkout is part of the SHADE workspace
// (scripts/install-guard.mjs), they keep pnpm from installing a second node_modules inside frontend/:
// - `updateConfig` turns off pnpm's install before a script (`verifyDepsBeforeRun`, on by default since pnpm 11), which
//   `pnpm <script>` run inside frontend/ starts against this repository's lockfile; the workspace's install holds them.
// - `preResolution` refuses an install, as the `preinstall` guard does, also when scripts are skipped (`--ignore-scripts`).
// A checkout on its own (CI too) keeps pnpm's defaults.
const { insideProblem, workspaceAbove } = require('./scripts/install-guard.mjs')

const workspace = workspaceAbove(__dirname)

module.exports = {
  hooks: {
    updateConfig: config => (workspace === null ? config : Object.assign(config, { verifyDepsBeforeRun: false })),
    preResolution: () => {
      if (workspace !== null) throw new Error(insideProblem(__dirname, workspace))
    }
  }
}
