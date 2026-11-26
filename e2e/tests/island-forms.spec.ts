import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '../test.ts'
import { initialView, resolvePage, scriptJson, toHtml, type RenderInput, type ResolvedNode } from '../../packages/render/src/index.ts'
import { bound, el, ex, lit, text, tree } from '../../packages/render/src/test-helpers.ts'
import type { EventHandler, TreeNode } from '../../packages/tree/src/index.ts'

/*
 * The islands' form arms in a real browser (decision 0016): what `createIsland` runs only where there is a DOM. A form
 * of an island sent by a `callRoute` (its values, the honeypot, how long it was open, the consent text; checked first,
 * sent once at a time, each way the route can answer), a form submitted by `submitForm`, and the account steps that read
 * a form's fields (`signIn`, `signUp`, `forgotPassword`, `resetPassword`, `confirm`, `signOut`). The pages are served
 * from the test as `render-dom.spec.ts` does, with the account API's routes faked through `page.route`: the islands'
 * own `accountStep` and the page's own `callRoute` talk to them over `fetch`.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const ZOD = dirname(createRequire(join(ROOT, 'packages/tree/package.json')).resolve('zod'))
// A secure context, as a site is: `crypto.randomUUID` (an idempotent call's key) exists only in one.
const ORIGIN = 'http://localhost:4173'

const IMPORTS = {
  '@shadestack/render/dom': '/m/packages/render/src/dom/index.ts',
  '@shadestack/render/island': '/m/packages/render/src/island-entry.ts',
  '@shadestack/render': '/m/packages/render/src/index.ts',
  '@shadestack/tree/html': '/m/packages/tree/src/html.ts',
  '@shadestack/tree/dom-names': '/m/packages/tree/src/dom-names.ts',
  '@shadestack/tree': '/m/packages/tree/src/index.ts',
  '@shadestack/expressions/evaluation': '/m/packages/expressions/src/evaluation.ts',
  '@shadestack/expressions': '/m/packages/expressions/src/index.ts',
  '@shadestack/styles/write': '/m/packages/styles/src/write.ts',
  '@shadestack/styles': '/m/packages/styles/src/index.ts',
  'zod': '/z/index.js'
}

/** A file under `base` for a module path, the way a bundler finds it: as written, with `.ts`, or its `index.ts`. */
function moduleFile(base: string, path: string): string | null {
  const file = resolve(base, path)
  if (!file.startsWith(base)) return null
  for (const candidate of [file, `${file}.ts`, join(file, 'index.ts')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

function pageWithIslands(nodes: readonly ResolvedNode[]): string {
  return nodes.map(node => node.kind === 'client-island'
    ? `${toHtml([node], { islandView: island => initialView(island.island) })}<script type="application/json" data-shade-island-data>${scriptJson(node.island)}</script>`
    : toHtml([node])).join('')
}

/** The page's script: the islands' runtime, with the page's own `callRoute` and proof-of-work solver. */
const MODULE_SCRIPT = `<script type="module">
      import { defineIslands } from '@shadestack/render/dom'
      window.islandErrors = []
      const callRoute = async (plugin, route, { method, query, body, baseUrl, idempotencyKey }) => {
        const search = query ? '?' + new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)])) : ''
        const response = await fetch(baseUrl + '/api/v1/account/' + plugin + route + search, {
          method,
          headers: { 'content-type': 'application/json', ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {})
        })
        const answer = await response.json().catch(() => null)
        if (!response.ok) throw Object.assign(new Error('Refused'), { status: response.status, key: answer?.error?.key })
        return answer
      }
      const solveChallenge = async challenge => 'solved-' + challenge.salt
      defineIslands({ callRoute, solveChallenge, onError: error => window.islandErrors.push(error) })
      window.ready = true
    </script>`

interface Opened { requests: { method: string, path: string, body: unknown, headers: Record<string, string> }[] }

/** What a faked route answers: a status and a body, once the test lets it (`hold`). */
type Reply = { status?: number, body?: unknown }
type Replies = (request: { method: string, path: string, body: unknown }) => Reply | undefined

async function open(page: Page, input: RenderInput, replies: Replies, { hash = '', hold }: { hash?: string, hold?: Promise<void> } = {}, tamper?: (html: string) => string): Promise<Opened> {
  const result = resolvePage(input)
  expect(result.issues).toEqual([])
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Island forms</title>
    <script type="importmap">${JSON.stringify({ imports: IMPORTS })}</script></head>
    <body><main>${pageWithIslands(result.nodes)}</main>${MODULE_SCRIPT}</body></html>`
  const opened: Opened = { requests: [] }
  await page.route(`${ORIGIN}/**`, async (route) => {
    const request = route.request()
    const path = decodeURIComponent(new URL(request.url()).pathname)
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: tamper ? tamper(html) : html })
    if (path.startsWith('/api/v1/account/')) {
      const body = request.postData() ? JSON.parse(request.postData()!) as unknown : undefined
      opened.requests.push({ method: request.method(), path, body, headers: await request.allHeaders() })
      if (hold) await hold
      const reply = replies({ method: request.method(), path, body }) ?? {}
      return route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.body ?? null) })
    }
    const [base, rest] = path.startsWith('/m/') ? [ROOT, path.slice(3)] : path.startsWith('/z/') ? [ZOD, path.slice(3)] : [null, '']
    const file = base ? moduleFile(base, rest) : null
    if (!file || (base === ROOT && !file.startsWith(join(ROOT, 'packages')))) return route.fulfill({ status: 404, body: 'Not found' })
    const source = readFileSync(file, 'utf8')
    return route.fulfill({ contentType: 'text/javascript', body: file.endsWith('.ts') ? stripTypeScriptTypes(source) : source })
  })
  await page.goto(`${ORIGIN}/${hash}`)
  await page.waitForFunction('window.ready === true')
  return opened
}

const island = (state: Record<string, unknown>, ...children: TreeNode[]): RenderInput => ({
  locale: 'en',
  tree: tree({ id: 'ci', type: 'island', render: 'client', state, children } as never)
})
const on = (event: EventHandler['on'], ...actions: Record<string, unknown>[]): { events: EventHandler[] } => ({ events: [{ on: event, actions } as EventHandler] })
const send = (extra: Record<string, unknown> = {}) => ({ action: 'callRoute', plugin: 'shop', route: '/orders', method: 'POST', status: 'how', result: 'answer', ...extra })
const count = bound('\'Done: \' + formatNumber(state.done)')

/** The order form: one control of each kind a form sends, and the ones it leaves out. */
function orderForm(events: { events: EventHandler[] }): TreeNode {
  const label = (id: string, forId: string, words: string) => el(`l-${id}`, 'label', { for: forId }, [text(`lt-${id}`, words)])
  return el('order', 'form', { id: 'order' }, [
    label('guest', 'guest', 'Name'),
    el('guest', 'input', { id: 'guest', name: 'guest', type: 'text', required: true }),
    label('gift', 'gift', 'Gift'),
    el('gift', 'input', { id: 'gift', name: 'gift', type: 'checkbox' }),
    el('small', 'input', { id: 'small', name: 'size', type: 'radio', value: 'small' }),
    el('large', 'input', { id: 'large', name: 'size', type: 'radio', value: 'large', checked: true }),
    el('colour', 'select', { name: 'colour' }, [el('o1', 'option', { value: 'red' }, [text('o1t', 'Red')]), el('o2', 'option', { value: 'blue' }, [text('o2t', 'Blue')])]),
    el('note', 'textarea', { name: 'note' }),
    label('website', 'website', 'Website'),
    el('website', 'input', { id: 'website', name: 'website', type: 'text' }),
    label('consent', 'consent', 'I agree to the terms'),
    el('consent', 'input', { id: 'consent', name: 'consent', type: 'checkbox' }),
    el('locked', 'input', { name: 'locked', type: 'text', value: 'never sent', disabled: true }),
    el('anonymous', 'input', { type: 'text', value: 'no name' }),
    el('send', 'input', { name: 'send', type: 'submit', value: 'Send' }),
    el('clear', 'input', { name: 'clear', type: 'reset', value: 'Clear' })
  ], events)
}

const states = {
  how: { type: 'text', initial: lit('') },
  answer: { type: 'answer', route: { plugin: 'shop', method: 'POST', route: '/orders' }, initial: lit(null) },
  done: { type: 'number', initial: lit(0) }
}
const then = { action: 'setState', state: 'done', value: ex('state.done + 1') }
const status = bound('\'Status: \' + state.how')

test.describe('a form of an island sent by a route call, in the browser (decision 0016)', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  // The submit is the form's own: the browser checks it first, so an invalid form never reaches the island.
  const fixed = () => island(states,
    orderForm(on('submit', send({ form: true }), then)),
    el('p', 'p', {}, [text('st', status)]),
    el('d', 'p', {}, [text('dt', count)]),
    el('quiet', 'button', { type: 'button' }, [text('qt', 'Send by name')], on('click', send({ form: 'order' }), then)),
    el('silent', 'button', { type: 'button' }, [text('sl', 'Send quietly')], on('click', send({ form: 'order', status: undefined, result: undefined })))
  )
  test('sends the values of every control it should, with the honeypot, the time it was open and the consent text, then shows the answer', async ({ page: tab }) => {
    const opened = await open(tab, fixed(), () => ({ body: { id: 'o1' } }))
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByLabel('Gift').check()
    await tab.getByLabel('Website').fill('http://bot.example')
    await tab.getByLabel('I agree to the terms').check()
    await tab.locator('select[name="colour"]').selectOption('blue')
    await tab.locator('textarea[name="note"]').fill('Leave it at the door')
    await tab.getByRole('radio').first().check()
    await tab.getByRole('button', { name: 'Send', exact: true }).first().click()
    await expect(tab.getByText('Status: done')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    const body = opened.requests[0]!.body as Record<string, unknown>
    expect(opened.requests[0]!.path).toBe('/api/v1/account/shop/orders')
    expect(body).toMatchObject({ guest: 'Sam', gift: true, size: 'small', colour: 'blue', note: 'Leave it at the door', website: 'http://bot.example', consent: 'I agree to the terms' })
    expect(typeof body.elapsedMs).toBe('number')
    // Not sent: a disabled control, one without a name, the buttons.
    expect(Object.keys(body).sort()).toEqual(['colour', 'consent', 'elapsedMs', 'gift', 'guest', 'note', 'size', 'website'])
    expect(await tab.evaluate('window.islandErrors')).toEqual([])
  })

  test('sends the other values as they are: an unchecked box is false, no consent leaves the text out', async ({ page: tab }) => {
    const opened = await open(tab, fixed(), () => ({ body: null }))
    await tab.getByLabel('Name').fill('Ann')
    await tab.getByRole('button', { name: 'Send', exact: true }).first().click()
    await expect(tab.getByText('Status: done')).toBeVisible()
    const body = opened.requests[0]!.body as Record<string, unknown>
    expect(body).toMatchObject({ guest: 'Ann', gift: false, size: 'large', colour: 'red', note: '', website: '' })
    expect(body).not.toHaveProperty('consent')
  })

  test('a form that is not filled in is not sent: its status says refused, and with none the island reports it', async ({ page: tab }) => {
    const opened = await open(tab, fixed(), () => ({ body: null }))
    // By name, from a button that is not a submit button: the browser's own check doesn't stop it first.
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Status: refused')).toBeVisible()
    await tab.getByRole('button', { name: 'Send quietly' }).click()
    await expect.poll(() => tab.evaluate('window.islandErrors.map(error => `${error.place}:${error.code}`)')).toEqual(['callRoute:empty'])
    expect(opened.requests).toEqual([])
    await expect(tab.getByText('Done: 0')).toBeVisible()
  })

  test('sends a form named by the action from a button outside it, and an action after the call runs only when it went well', async ({ page: tab }) => {
    const opened = await open(tab, fixed(), () => ({ body: { id: 'o2' } }))
    await tab.getByLabel('Name').fill('Kim')
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    expect(opened.requests.map(request => (request.body as { guest: string }).guest)).toEqual(['Kim'])
  })

  for (const [name, reply, status] of [
    ['too often', { status: 429, body: { error: { key: 'api.errors.rateLimit' } } }, 'busy'],
    ['closed for maintenance', { status: 503, body: { error: { key: 'api.errors.maintenance' } } }, 'closed'],
    ['unavailable without that key', { status: 503, body: {} }, 'failed'],
    ['refused for a value', { status: 422, body: { error: { key: 'shop.errors.empty' } } }, 'refused'],
    ['failing', { status: 500, body: {} }, 'failed']
  ] as const) {
    test(`shows how a call answered ${name} (${status}), keeps the form as it was and stops the actions after it`, async ({ page: tab }) => {
      await open(tab, fixed(), () => reply)
      await tab.getByLabel('Name').fill('Sam')
      await tab.getByRole('button', { name: 'Send by name' }).click()
      await expect(tab.getByText(`Status: ${status}`)).toBeVisible()
      await expect(tab.getByText('Done: 0')).toBeVisible()
      await expect(tab.getByLabel('Name')).toHaveValue('Sam')
    })
  }

  test('without a status a failing call is reported with its code and nothing is shown', async ({ page: tab }) => {
    await open(tab, fixed(), () => ({ status: 500, body: {} }))
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Send quietly' }).click()
    await expect.poll(() => tab.evaluate('window.islandErrors.map(error => `${error.place}:${error.code}`)')).toEqual(['callRoute:failed'])
  })

  test('sends a form once at a time: a second send while the first is on its way is dropped, and the form is free again after', async ({ page: tab }) => {
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const opened = await open(tab, fixed(), () => ({ body: { id: 'o3' } }), { hold: held })
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Status: sending')).toBeVisible()
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await tab.getByRole('button', { name: 'Send', exact: true }).first().click()
    // Neither send went out, and none changed the status.
    await tab.waitForTimeout(100)
    expect(opened.requests).toHaveLength(1)
    release()
    await expect(tab.getByText('Status: done')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Done: 2')).toBeVisible()
    expect(opened.requests).toHaveLength(2)
  })

  test('a call that failed frees its form too', async ({ page: tab }) => {
    let fail = true
    const opened = await open(tab, fixed(), () => fail ? { status: 500, body: {} } : { body: null })
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Status: failed')).toBeVisible()
    fail = false
    await tab.getByRole('button', { name: 'Send by name' }).click()
    await expect(tab.getByText('Status: done')).toBeVisible()
    expect(opened.requests).toHaveLength(2)
  })

  test('an action that names a form the island does not have is reported, never sent', async ({ page: tab }) => {
    const opened = await open(tab, fixed(), () => ({ body: null }), {}, html => html.replaceAll('&quot;form&quot;:&quot;order&quot;', '&quot;form&quot;:&quot;gone&quot;').replaceAll('"form":"order"', '"form":"gone"'))
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Send quietly' }).click()
    await expect.poll(() => tab.evaluate('window.islandErrors.map(error => `${error.place}:${error.code}`)')).toEqual(['callRoute:structure'])
    expect(opened.requests).toEqual([])
  })

  test('solves the plugin\'s challenge first and sends the answer with the form, a key for an idempotent call that is kept until it went through', async ({ page: tab }) => {
    const input = fixed()
    const json = JSON.stringify(input).replace('"form":true', '"form":true,"challenge":true,"idempotent":true')
    let first = true
    const opened = await open(tab, JSON.parse(json) as RenderInput, ({ method, path }) => {
      if (method === 'GET' && path.endsWith('/challenge')) return { body: { salt: 's1' } }
      if (first) {
        first = false
        return { status: 500, body: {} }
      }
      return { body: { id: 'o4' } }
    })
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Send', exact: true }).first().click()
    await expect(tab.getByText('Status: failed')).toBeVisible()
    await tab.getByRole('button', { name: 'Send', exact: true }).first().click()
    await expect(tab.getByText('Status: done')).toBeVisible()
    const posts = opened.requests.filter(request => request.method === 'POST')
    expect(posts.map(request => (request.body as { altcha: string }).altcha)).toEqual(['solved-s1', 'solved-s1'])
    const keys = posts.map(request => request.headers['idempotency-key'])
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
  })

  test('submitForm submits the island\'s form by its id: the browser checks it, and the submit event sends it', async ({ page: tab }) => {
    const input = island(states,
      orderForm(on('submit', send({ form: true }), then)),
      el('p', 'p', {}, [text('st', status)]),
      el('d', 'p', {}, [text('dt', count)]),
      el('go', 'button', { type: 'button' }, [text('gt', 'Submit it')], on('click', { action: 'submitForm', form: 'order' }, { action: 'setState', state: 'how', value: ex('\'after submit\'') })))
    const opened = await open(tab, input, () => ({ body: null }))
    // Not filled in: the browser refuses it and the island's send never starts; the actions after the click go on.
    await tab.getByRole('button', { name: 'Submit it' }).click()
    await expect(tab.getByText('Status: after submit')).toBeVisible()
    expect(opened.requests).toEqual([])
    await tab.getByLabel('Name').fill('Sam')
    await tab.getByRole('button', { name: 'Submit it' }).click()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    expect(opened.requests).toHaveLength(1)
    expect(await tab.evaluate('window.islandErrors')).toEqual([])
  })

  test('submitForm with an id the island does not have is reported', async ({ page: tab }) => {
    const input = island(states,
      orderForm(on('submit', send({ form: true }), then)),
      el('go', 'button', { type: 'button' }, [text('gt', 'Submit it')], on('click', { action: 'submitForm', form: 'order' })))
    await open(tab, input, () => ({ body: null }), {}, html => html.replaceAll('&quot;form&quot;:&quot;order&quot;', '&quot;form&quot;:&quot;gone&quot;').replaceAll('"form":"order"', '"form":"gone"'))
    await tab.getByRole('button', { name: 'Submit it' }).click()
    await expect.poll(() => tab.evaluate('window.islandErrors.map(error => `${error.place}:${error.code}`)')).toEqual(['submitForm:structure'])
  })
})

const accountStates = {
  how: { type: 'text', initial: lit('') },
  who: { type: 'account', initial: lit(null) },
  done: { type: 'number', initial: lit(0) }
}
const account = (step: string, extra: Record<string, unknown> = {}) => ({ action: 'account', step, status: 'how', account: 'who', ...extra })
const who = bound('\'Who: \' + (state.who.name ?? \'nobody\')')

function accountPage(): RenderInput {
  const field = (id: string, name: string, type: string, words: string, extra: Record<string, unknown> = {}) => [
    el(`l-${id}`, 'label', { for: id }, [text(`lt-${id}`, words)]),
    el(id, 'input', { id, name, type, ...extra })
  ]
  return island(accountStates,
    el('signin', 'form', { id: 'signin' }, [
      ...field('in-email', 'email', 'email', 'Sign-in email', { required: true }),
      ...field('in-password', 'password', 'password', 'Sign-in password', { required: true }),
      el('in-go', 'button', { type: 'submit' }, [text('in-go-t', 'Sign in')])
    ], on('submit', account('signIn'), then)),
    el('signup', 'form', { id: 'signup' }, [
      ...field('up-name', 'fullName', 'text', 'Full name'),
      ...field('up-email', 'email', 'email', 'Sign-up email', { required: true }),
      ...field('up-password', 'password', 'password', 'Sign-up password', { required: true }),
      el('up-go', 'button', { type: 'submit' }, [text('up-go-t', 'Sign up')])
    ], on('submit', account('signUp'), then)),
    el('forgot', 'form', { id: 'forgot' }, [
      ...field('fg-email', 'email', 'email', 'Forgot email', { required: true }),
      el('fg-go', 'button', { type: 'submit' }, [text('fg-go-t', 'Send a link')])
    ], on('submit', account('forgotPassword'))),
    el('fresh', 'form', { id: 'fresh' }, [
      ...field('fr-password', 'password', 'password', 'New password', { required: true }),
      el('fr-go', 'button', { type: 'submit' }, [text('fr-go-t', 'Choose')])
    ], on('submit', account('resetPassword'))),
    el('confirm', 'form', { id: 'confirmation' }, [
      ...field('cf-password', 'password', 'password', 'Confirm password', { required: true }),
      el('cf-go', 'button', { type: 'submit' }, [text('cf-go-t', 'Confirm')])
    ], on('submit', account('confirm'))),
    el('by-name', 'button', { type: 'button' }, [text('bn', 'Sign in by name')], on('click', account('signIn', { form: 'signin' }), then)),
    el('out', 'button', { type: 'button' }, [text('out-t', 'Sign out')], on('click', account('signOut'), then)),
    el('how', 'p', {}, [text('how-t', bound('\'Step: \' + state.how'))]),
    el('who', 'p', {}, [text('who-t', who)]),
    el('done', 'p', {}, [text('done-t', count)])
  )
}

test.describe('the account steps of an island that read a form, in the browser (decision 0010)', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  const API = '/api/v1/account'
  const session = { account: { id: 'a1', name: 'Sam', email: 'sam@example.org' } }

  test('signs in with the form\'s email and password only, then clears and resets the form, shows who and runs the actions after', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), ({ path }) => path === `${API}/session` ? { body: session } : { body: { ok: true } })
    await tab.getByLabel('Sign-in email').fill('sam@example.org')
    await tab.getByLabel('Sign-in password').fill('correct horse')
    await tab.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(tab.getByText('Step: signedIn')).toBeVisible()
    await expect(tab.getByText('Who: Sam')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    expect(opened.requests.map(request => `${request.method} ${request.path}`)).toEqual([`POST ${API}/sign-in`, `GET ${API}/session`])
    expect(opened.requests[0]!.body).toEqual({ email: 'sam@example.org', password: 'correct horse' })
    await expect(tab.getByLabel('Sign-in email')).toHaveValue('')
    await expect(tab.getByLabel('Sign-in password')).toHaveValue('')
    expect(await tab.evaluate('window.islandErrors')).toEqual([])
  })

  test('a wrong password clears the password field, keeps the email, shows the step\'s status and stops the actions after it', async ({ page: tab }) => {
    await open(tab, accountPage(), () => ({ status: 401, body: { error: { key: 'accounts.errors.wrongPassword' } } }))
    await tab.getByLabel('Sign-in email').fill('sam@example.org')
    await tab.getByLabel('Sign-in password').fill('wrong')
    await tab.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(tab.getByText('Step: wrong')).toBeVisible()
    await expect(tab.getByLabel('Sign-in password')).toHaveValue('')
    await expect(tab.getByLabel('Sign-in email')).toHaveValue('sam@example.org')
    await expect(tab.getByText('Done: 0')).toBeVisible()
    await expect(tab.getByText('Who: nobody')).toBeVisible()
  })

  for (const [name, reply, status] of [
    ['an address that is not confirmed', { status: 403, body: { error: { key: 'accounts.errors.notConfirmed' } } }, 'notConfirmed'],
    ['accounts switched off', { status: 404, body: {} }, 'unavailable'],
    ['too many tries', { status: 429, body: {} }, 'tooMany']
  ] as const) {
    test(`shows ${name} as ${status}`, async ({ page: tab }) => {
      await open(tab, accountPage(), () => reply)
      await tab.getByLabel('Sign-in email').fill('sam@example.org')
      await tab.getByLabel('Sign-in password').fill('x')
      await tab.getByRole('button', { name: 'Sign in', exact: true }).click()
      await expect(tab.getByText(`Step: ${status}`)).toBeVisible()
      await expect(tab.getByText('Done: 0')).toBeVisible()
    })
  }

  test('a form that is not filled in is not sent and changes nothing, however it is started', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }))
    await tab.getByRole('button', { name: 'Sign in by name' }).click()
    await tab.getByRole('button', { name: 'Sign in', exact: true }).click()
    await tab.waitForTimeout(100)
    expect(opened.requests).toEqual([])
    await expect(tab.getByText('Step:', { exact: true })).toBeVisible()
    await expect(tab.getByText('Done: 0')).toBeVisible()
  })

  test('sends the form named by the step from a button outside it', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), ({ path }) => path === `${API}/session` ? { body: session } : { body: { ok: true } })
    await tab.getByLabel('Sign-in email').fill('sam@example.org')
    await tab.getByLabel('Sign-in password').fill('pw')
    await tab.getByRole('button', { name: 'Sign in by name' }).click()
    await expect(tab.getByText('Who: Sam')).toBeVisible()
    expect(opened.requests[0]!.body).toEqual({ email: 'sam@example.org', password: 'pw' })
  })

  test('sends one step at a time per form: a second start while the first is on its way is dropped', async ({ page: tab }) => {
    let release: () => void = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const opened = await open(tab, accountPage(), ({ path }) => path === `${API}/session` ? { body: session } : { body: { ok: true } }, { hold: held })
    await tab.getByLabel('Sign-in email').fill('sam@example.org')
    await tab.getByLabel('Sign-in password').fill('pw')
    await tab.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(tab.getByText('Step: sending')).toBeVisible()
    await tab.getByRole('button', { name: 'Sign in by name' }).click()
    await tab.waitForTimeout(100)
    expect(opened.requests).toHaveLength(1)
    release()
    await expect(tab.getByText('Who: Sam')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
  })

  test('signs up with the name, address and password, clears the password and, as it went as asked, resets the form', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: { ok: true } }))
    await tab.getByLabel('Full name').fill('Sam Jansen')
    await tab.getByLabel('Sign-up email').fill('sam@example.org')
    await tab.getByLabel('Sign-up password').fill('a long enough password')
    await tab.getByRole('button', { name: 'Sign up' }).click()
    await expect(tab.getByText('Step: checkEmail')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    expect(opened.requests[0]!.body).toMatchObject({ name: 'Sam Jansen', email: 'sam@example.org', password: 'a long enough password', back: `${ORIGIN}` })
    await expect(tab.getByLabel('Full name')).toHaveValue('')
    await expect(tab.getByLabel('Sign-up email')).toHaveValue('')
  })

  test('a password that is too short is told apart from other failures and the form keeps what was typed but the password', async ({ page: tab }) => {
    await open(tab, accountPage(), () => ({ status: 422, body: { error: { key: 'accounts.errors.passwordLength' } } }))
    await tab.getByLabel('Full name').fill('Sam Jansen')
    await tab.getByLabel('Sign-up email').fill('sam@example.org')
    await tab.getByLabel('Sign-up password').fill('short')
    await tab.getByRole('button', { name: 'Sign up' }).click()
    await expect(tab.getByText('Step: tooShort')).toBeVisible()
    await expect(tab.getByLabel('Sign-up password')).toHaveValue('')
    await expect(tab.getByLabel('Full name')).toHaveValue('Sam Jansen')
    await expect(tab.getByText('Done: 0')).toBeVisible()
  })

  test('asks for a link to choose another password with only the address', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }))
    await tab.getByLabel('Forgot email').fill('sam@example.org')
    await tab.getByRole('button', { name: 'Send a link' }).click()
    await expect(tab.getByText('Step: linkSent')).toBeVisible()
    expect(opened.requests[0]!.body).toEqual({ email: 'sam@example.org', back: ORIGIN })
  })

  test('a password reset from an email\'s link sends the token from the address with the new password, and the token leaves the address bar', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }), { hash: '#reset=token-1' })
    await expect.poll(() => tab.evaluate('location.hash')).toBe('#reset=token-1')
    await tab.getByLabel('New password').fill('a new password')
    await tab.getByRole('button', { name: 'Choose' }).click()
    await expect(tab.getByText('Step: passwordChanged')).toBeVisible()
    expect(opened.requests[0]!.body).toEqual({ token: 'token-1', password: 'a new password' })
    expect(await tab.evaluate('location.hash')).toBe('')
    await expect(tab.getByLabel('New password')).toHaveValue('')
  })

  test('a password reset without an email\'s link says the link has expired, without a request', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }))
    await tab.getByLabel('New password').fill('a new password')
    await tab.getByRole('button', { name: 'Choose' }).click()
    await expect(tab.getByText('Step: linkExpired')).toBeVisible()
    expect(opened.requests).toEqual([])
  })

  test('confirming from an email\'s link needs the password: a wrong one leaves the step open, the right one signs in', async ({ page: tab }) => {
    let wrong = true
    const opened = await open(tab, accountPage(), ({ path }) => path === `${API}/confirm` && wrong ? { status: 401, body: {} } : path === `${API}/session` ? { body: session } : { body: null }, { hash: '#confirm=token-2' })
    await tab.getByLabel('Confirm password').fill('nope')
    await tab.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(tab.getByText('Step: wrong')).toBeVisible()
    wrong = false
    await tab.getByLabel('Confirm password').fill('right')
    await tab.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(tab.getByText('Step: confirmed')).toBeVisible()
    expect(opened.requests.filter(request => request.path === `${API}/confirm`).map(request => request.body)).toEqual([{ token: 'token-2', password: 'nope' }, { token: 'token-2', password: 'right' }])
  })

  test('a step without a form (sign out) needs none, and runs the actions after it when it went as asked', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }))
    await tab.getByRole('button', { name: 'Sign out' }).click()
    await expect(tab.getByText('Step: signedOut')).toBeVisible()
    await expect(tab.getByText('Done: 1')).toBeVisible()
    expect(opened.requests.map(request => `${request.method} ${request.path}`)).toEqual([`POST ${API}/sign-out`])
  })

  test('a step that names a form the island does not have is reported, never sent', async ({ page: tab }) => {
    const opened = await open(tab, accountPage(), () => ({ body: null }), {}, html => html.replaceAll('&quot;form&quot;:&quot;signin&quot;', '&quot;form&quot;:&quot;gone&quot;').replaceAll('"form":"signin"', '"form":"gone"'))
    await tab.getByRole('button', { name: 'Sign in by name' }).click()
    await expect.poll(() => tab.evaluate('window.islandErrors.map(error => `${error.place}:${error.code}`)')).toEqual(['account:structure'])
    expect(opened.requests).toEqual([])
  })
})
