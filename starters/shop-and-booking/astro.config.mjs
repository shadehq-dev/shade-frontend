// @ts-check
import node from '@astrojs/node'
import { defineConfig, envField } from 'astro/config'

export default defineConfig({
  // The pages read the products and the free times from SHADE when they are asked for, so a published change shows at
  // once and a build needs no SHADE.
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  env: {
    schema: {
      // SHADE's address, which the pages' server reads the products from.
      SHADE_API_URL: envField.string({ context: 'server', access: 'public', default: 'http://localhost:3000' }),
      // A read token (SHADE's admin: Settings, API tokens, scope `read`), for the list of products.
      SHADE_API_TOKEN: envField.string({ context: 'server', access: 'secret', default: '' }),
      // Where visitors' browsers call SHADE's account API (the cart, checkout, booking, signing in): this site's own
      // address when its proxy sends `/api/v1/account/*` to SHADE; empty: SHADE_API_URL.
      SHADE_ACCOUNT_URL: envField.string({ context: 'server', access: 'public', default: '' }),
      // The site's language: the pages' words, the amounts, the payment page and the emails.
      SITE_LANGUAGE: envField.string({ context: 'server', access: 'public', default: 'en' })
    }
  }
})
