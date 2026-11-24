import type { NextConfig } from 'next'

const config: NextConfig = {
  // SHADE's packages ship their TypeScript source: Next compiles them.
  transpilePackages: ['@shadestack/next', '@shadestack/client', '@shadestack/core', '@shadestack/render', '@shadestack/tree', '@shadestack/interactions', '@shadestack/styles', '@shadestack/expressions', '@shadestack/a11y', '@shadestack/svg'],
  // Inside the SHADE workspace the packages are installed at the workspace's root, above shade-frontend's own git root,
  // where Next stops looking; the kit's checks name it (scripts/starters.mjs). A site of its own leaves it unset.
  ...(process.env.SHADE_WORKSPACE_ROOT ? { turbopack: { root: process.env.SHADE_WORKSPACE_ROOT } } : {})
}

export default config
