// @ts-check
import node from '@astrojs/node'
import { defineConfig, envField } from 'astro/config'

export default defineConfig({
  // The pages read the free times from SHADE when they are asked for, so a change of opening hours shows at once and a
  // build needs no SHADE.
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  env: {
    schema: {
      // SHADE's address, which the visitor's browser calls when SHADE_ACCOUNT_URL is empty.
      SHADE_API_URL: envField.string({ context: 'server', access: 'public', default: 'http://localhost:3000' }),
      // Where visitors' browsers call SHADE's account API (the booking, signing in): this site's own
      // address when its proxy sends `/api/v1/account/*` to SHADE; empty: SHADE_API_URL.
      SHADE_ACCOUNT_URL: envField.string({ context: 'server', access: 'public', default: '' }),
      // The site's language: the pages' words, the times and the emails.
      SITE_LANGUAGE: envField.string({ context: 'server', access: 'public', default: 'en' })
    }
  }
})
