import { describe, expect, it, vi } from 'vitest'
import type { TreeNode } from '@shadestack/tree'
import { toHtml } from '../src/html.ts'
import { createIsland, styleIslandWrapper, type IslandError, type IslandOptions } from '../src/island.ts'
import { resolvePage, type LibraryComponent } from '../src/resolve.ts'
import type { ClientIslandData } from '../src/resolved.ts'
import { bound, el, ex, lit, text, tree } from '../src/test-helpers.ts'

/** The first client island of a page with these nodes in one island with this state. */
function islandOf(children: TreeNode[], state: Record<string, unknown>, input: Record<string, unknown> = {}): ClientIslandData {
  const result = resolvePage({ tree: tree({ id: 'ci', type: 'island', render: 'client', state, children } as TreeNode), locale: 'en', ...input })
  // What fails in the first view is reported as the island's issue (resolve.test.ts); the rest must be clean.
  expect(result.issues.filter(issue => issue.island === undefined)).toEqual([])
  return result.islands[0]!
}

const click = (actions: unknown[]) => [{ on: 'click' as const, actions: actions as never }]

describe('client islands (decision 0016)', () => {
  it('changes state on events and shows it, with values of exactly the state\'s type', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('t', bound('formatNumber(state.count)'))], { events: click([{ action: 'setState', state: 'count', value: ex('state.count + 1') }]) }),
      el('o', 'button', { type: 'button' }, [text('u', 'Toggle')], { events: click([{ action: 'toggleState', state: 'open' }]) }),
      { id: 'if', type: 'if', condition: bound('state.open'), then: [el('p', 'p', {}, [text('v', 'Open')])], else: [] } as TreeNode
    ], { count: { type: 'number', initial: lit(1) }, open: { type: 'boolean', initial: lit(false) } })
    const island = createIsland(data)
    const view = () => toHtml(island.view())
    expect(view()).toBe('<button type="button" data-shade-on="0">1</button><button type="button" data-shade-on="1">Toggle</button>')
    const seen = vi.fn()
    island.subscribe(seen)
    await island.dispatch(0, 'click', { value: '', checked: false })
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(view()).toBe('<button type="button" data-shade-on="0">2</button><button type="button" data-shade-on="1">Toggle</button><p>Open</p>')
    expect(seen).toHaveBeenCalledTimes(2)
    expect(island.answers(0, 'keydown')).toBeNull()
  })

  it('writes a fixed set\'s value and a number kept to its range on the wrapper, for styles, and keeps the set to its options', async () => {
    const state = {
      picked: { type: 'text', options: ['all', 'site'], initial: lit('site') },
      size: { type: 'number', range: { min: 0, max: 96 }, initial: lit(40) },
      count: { type: 'number', initial: lit(1) }
    }
    const children = [
      el('a', 'button', { type: 'button' }, [text('t', 'All')], { events: click([{ action: 'setState', state: 'picked', value: ex('\'all\'') }, { action: 'setState', state: 'size', value: ex('state.size * 5') }]) }),
      el('b', 'button', { type: 'button' }, [text('u', 'None')], { events: click([{ action: 'setState', state: 'picked', value: ex('\'no\' + \'ne\'') }]) })
    ]
    // The first view's wrapper holds the fixed set's value already.
    const page = resolvePage({ tree: tree({ id: 'ci', type: 'island', render: 'client', state, children } as TreeNode), locale: 'en' })
    expect(page.nodes[0]).toMatchObject({ kind: 'client-island', attributes: { 'data-shade-island': 'ci', 'data-shade-state': 'picked:site' } })
    const errors: IslandError[] = []
    const island = createIsland(islandOf(children, state), { onError: error => errors.push(error) })
    const attributes = new Map<string, string>()
    const properties = new Map<string, string>()
    const wrapper = {
      getAttribute: (name: string) => attributes.get(name) ?? null,
      setAttribute: (name: string, value: string) => attributes.set(name, value),
      style: { setProperty: (name: string, value: string) => properties.set(name, value), removeProperty: (name: string) => properties.delete(name) }
    } as unknown as Element
    const stop = styleIslandWrapper(island, island.types, wrapper)
    expect(attributes.get('data-shade-state')).toBe('picked:site')
    expect(properties.get('--shade-value-size')).toBe('40')
    await island.dispatch(0, 'click', { value: '', checked: false })
    expect(attributes.get('data-shade-state')).toBe('picked:all')
    expect(island.state().size).toBe(200)
    expect(properties.get('--shade-value-size')).toBe('96')
    // A text outside the set is refused like a value of another type.
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(island.state().picked).toBe('all')
    expect(errors).toEqual([{ island: 'ci', place: 'setState', code: 'type' }])
    stop()
    // An island with neither writes nothing.
    const plain = createIsland(islandOf([text('v', 'Plain')], { count: state.count }))
    expect(plain.types).toEqual({ count: { type: 'number' } })
    const written = vi.fn()
    expect(styleIslandWrapper(plain, plain.types, { setAttribute: written } as unknown as Element)).toBeTypeOf('function')
    expect(written).not.toHaveBeenCalled()
  })

  it('reads what was typed, and refuses a value that doesn\'t fit the state, reporting it without the value', async () => {
    const data = islandOf([
      el('i', 'input', { type: 'text' }, undefined, { events: [{ on: 'input', actions: [{ action: 'setState', state: 'query', value: ex('event.value') }] }] }),
      el('n', 'input', { type: 'text' }, undefined, { events: [{ on: 'input', actions: [{ action: 'setState', state: 'count', value: ex('length(event.value)') }, { action: 'setState', state: 'query', value: ex('\'after\'') }] }] }),
      text('t', bound('state.query'))
    ], { query: { type: 'text', initial: lit('') }, count: { type: 'boolean', initial: lit(false) } })
    const errors: IslandError[] = []
    const island = createIsland(data, { onError: error => errors.push(error) })
    await island.dispatch(0, 'input', { value: 'rope <b>', checked: false })
    expect(toHtml(island.view())).toContain('rope &lt;b&gt;')
    // A number into on/off state: refused, and the actions after it don't run.
    await island.dispatch(1, 'input', { value: 'secret text', checked: false })
    expect(island.state().query).toBe('rope <b>')
    expect(errors).toEqual([{ island: 'ci', place: 'setState', code: 'type' }])
    expect(JSON.stringify(errors)).not.toContain('secret')
  })

  it('navigates only to URLs on the links\' allow-list, whatever was typed', async () => {
    const data = islandOf([
      el('i', 'input', { type: 'url' }, undefined, { events: [{ on: 'input', actions: [{ action: 'setState', state: 'to', value: ex('event.value') }] }] }),
      el('a', 'button', { type: 'button' }, [text('t', 'Go')], { events: click([{ action: 'navigate', to: bound('state.to') }]) })
    ], { to: { type: 'text', initial: lit('/start') } })
    const navigate = vi.fn()
    const errors: IslandError[] = []
    const island = createIsland(data, { navigate, onError: error => errors.push(error) })
    expect(island.answers(1, 'click')).toEqual({ prevent: true })
    await island.dispatch(1, 'click', { value: '', checked: false })
    for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', '//evil.example']) {
      await island.dispatch(0, 'input', { value: url, checked: false })
      await island.dispatch(1, 'click', { value: '', checked: false })
    }
    await island.dispatch(0, 'input', { value: 'https://example.com/next', checked: false })
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(navigate.mock.calls).toEqual([['/start'], ['https://example.com/next']])
    expect(errors.map(error => error.code)).toEqual(['url', 'url', 'url', 'url', 'url'])
  })

  it('checks live URL attributes in the browser too', () => {
    const data = islandOf([el('a', 'a', { href: bound('state.to') }, [text('t', 'x')])], { to: { type: 'text', initial: lit('javascript:alert(1)') } })
    const errors: IslandError[] = []
    expect(toHtml(createIsland(data, { onError: error => errors.push(error) }).view())).toBe('<a>x</a>')
    expect(errors).toEqual([{ island: 'ci', place: 'attributes.href', code: 'url' }])
  })

  it('calls a plugin\'s visitor route with the body\'s values', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('t', 'Save')], { events: click([{ action: 'callRoute', plugin: 'wishlist', route: '/items', method: 'POST', body: { name: ex('state.name'), page: ex('entry.title') } }]) })
    ], { name: { type: 'text', initial: lit('Rope') } }, { entry: { title: 'Shop', secret: 'x' } })
    const callRoute = vi.fn(async () => null)
    await createIsland(data, { callRoute }).dispatch(0, 'click', { value: '', checked: false })
    expect(callRoute).toHaveBeenCalledWith('wishlist', '/items', { method: 'POST', baseUrl: '', body: { name: 'Rope', page: 'Shop' } })
    expect(JSON.stringify(data)).not.toContain('secret')
  })

  it('keeps a route\'s answer and says how the call went; a call that doesn\'t go well stops the actions after it', async () => {
    const call = { action: 'callRoute', plugin: 'bookings', route: '/slots', method: 'GET', query: { offset: ex('state.offset'), tags: ex('state.tags') }, result: 'slots', status: 'how' }
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('t', 'Later')], { events: click([call, { action: 'setState', state: 'offset', value: ex('state.offset + 7') }]) }),
      { id: 'e', type: 'each', source: bound('state.slots.days'), item: 'day', key: ex('day.label'), children: [text('d', bound('day.label'))] } as TreeNode,
      text('h', bound('state.how'))
    ], { offset: { type: 'number', initial: lit(0) }, tags: { type: 'list', items: 'text', initial: lit(['a']) }, slots: { type: 'answer', route: { plugin: 'bookings', method: 'GET', route: '/slots' }, initial: lit(null) }, how: { type: 'text', initial: lit('') } })
    let fail: number | null = null
    let key = ''
    const callRoute = vi.fn(async () => {
      if (fail !== null) throw Object.assign(new Error('no'), { status: fail, key })
      return { days: [{ label: 'Monday 2 November' }] }
    })
    const errors: IslandError[] = []
    const island = createIsland(data, { callRoute, onError: error => errors.push(error) })
    await island.dispatch(0, 'click', { value: '', checked: false })
    // Only text, numbers and on/off go in the address.
    expect(callRoute).toHaveBeenCalledWith('bookings', '/slots', { method: 'GET', baseUrl: '', query: { offset: 0 } })
    expect(toHtml(island.view())).toContain('Monday 2 November')
    expect(island.state()).toMatchObject({ offset: 7, how: 'done' })
    for (const [status, how] of [[429, 'busy'], [422, 'refused'], [401, 'refused'], [500, 'failed']] as const) {
      fail = status
      await island.dispatch(0, 'click', { value: '', checked: false })
      expect(island.state()).toMatchObject({ offset: 7, how })
    }
    // SHADE in maintenance mode (decision 0004 point 14): closed, not failed; another 503 is still failed.
    fail = 503
    await island.dispatch(0, 'click', { value: '', checked: false })
    expect(island.state()).toMatchObject({ how: 'failed' })
    key = 'api.errors.maintenance'
    await island.dispatch(0, 'click', { value: '', checked: false })
    expect(island.state()).toMatchObject({ how: 'closed' })
    // The last answer stays; nothing is reported: the island shows its status.
    expect(toHtml(island.view())).toContain('Monday 2 November')
    expect(errors).toEqual([])
  })

  it('keeps an idempotency key for an action until a call of it is done, so trying again never orders twice', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('t', 'Pay')], { events: click([{ action: 'callRoute', plugin: 'shop', route: '/checkout', method: 'POST', idempotent: true, status: 'how' }]) })
    ], { how: { type: 'text', initial: lit('') } })
    const keys: (string | undefined)[] = []
    let fail = true
    const callRoute = vi.fn(async (_plugin: string, _route: string, options: { idempotencyKey?: string }) => {
      keys.push(options.idempotencyKey)
      if (fail) throw Object.assign(new Error('no'), { status: 503 })
      return null
    })
    const island = createIsland(data, { callRoute })
    await island.dispatch(0, 'click', { value: '', checked: false })
    fail = false
    await island.dispatch(0, 'click', { value: '', checked: false })
    await island.dispatch(0, 'click', { value: '', checked: false })
    // The failed try and the one after it share a key; once done, the next order is a new one.
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('makes the idempotency key without crypto.randomUUID, as on a page over plain HTTP', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('t', 'Pay')], { events: click([{ action: 'callRoute', plugin: 'shop', route: '/checkout', method: 'POST', idempotent: true, status: 'how' }]) })
    ], { how: { type: 'text', initial: lit('') } })
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (array: Uint8Array<ArrayBuffer>) => real.getRandomValues(array) })
    try {
      const callRoute = vi.fn(async (_plugin: string, _route: string, _options: { idempotencyKey?: string }) => null)
      const island = createIsland(data, { callRoute })
      await island.dispatch(0, 'click', { value: '', checked: false })
      expect(callRoute).toHaveBeenCalledTimes(1)
      expect(callRoute.mock.calls[0]![2].idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(island.state()).not.toMatchObject({ how: 'failed' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('repeats a GET call while its condition holds, for two minutes at most', async () => {
    const data = islandOf([
      el('p', 'p', {}, [text('t', bound('state.order.status ?? \'\''))], { events: [{ on: 'load', actions: [{ action: 'callRoute', plugin: 'shop', route: '/status', method: 'GET', result: 'order', repeat: { every: 2, while: ex('state.order.status == \'pending\'') } }] }] })
    ], { order: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/status' }, initial: lit(null) } })
    const answers = ['pending', 'pending', 'paid']
    const callRoute = vi.fn(async () => ({ status: answers.shift() ?? 'paid' }))
    const waits: (() => void)[] = []
    const island = createIsland(data, { callRoute, schedule: run => void waits.push(run) })
    await island.start()
    while (waits.length) {
      waits.shift()!()
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    expect(callRoute).toHaveBeenCalledTimes(3)
    expect(island.state().order).toEqual({ status: 'paid' })
    // Still pending after two minutes: it stops asking.
    vi.useFakeTimers()
    try {
      const pending = vi.fn(async () => ({ status: 'pending' }))
      const later: (() => void)[] = []
      const slow = createIsland(data, { callRoute: pending, schedule: run => void later.push(run) })
      await slow.start()
      for (let at = 0; at < 100 && later.length; at++) {
        vi.advanceTimersByTime(2000)
        later.shift()!()
        await vi.runAllTimersAsync()
      }
      expect(pending.mock.calls.length).toBeLessThanOrEqual(61)
      expect(later).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('calls a realtime repeating call again as soon as SHADE says it changed, skipping the scheduled one, and stops listening when done', async () => {
    const data = islandOf([
      el('p', 'p', {}, [text('t', bound('state.order.status ?? \'\''))], { events: [{ on: 'load', actions: [{ action: 'callRoute', plugin: 'shop', route: '/status', method: 'GET', query: { order: ex('\'o 1\'') }, result: 'order', repeat: { every: 30, while: ex('state.order.status == \'pending\''), realtime: true } }] }] })
    ], { order: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/status' }, initial: lit(null) } })
    const answers = ['pending', 'pending', 'paid']
    const callRoute = vi.fn(async () => ({ status: answers.shift() ?? 'paid' }))
    const waits: (() => void)[] = []
    const addresses: string[] = []
    const changes: (() => void)[] = []
    const stop = vi.fn()
    const island = createIsland(data, {
      callRoute,
      schedule: run => void waits.push(run),
      listen: (address, changed) => {
        addresses.push(address)
        changes.push(changed)
        return stop
      }
    })
    await island.start()
    // One listener for the route at the address its call has, while it repeats.
    expect(addresses).toEqual(['/api/v1/account/shop/status?order=o+1'])
    changes[0]!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(callRoute).toHaveBeenCalledTimes(2)
    expect(addresses).toHaveLength(1)
    // The call scheduled before the update is skipped; the one after it runs.
    waits.shift()!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(callRoute).toHaveBeenCalledTimes(2)
    changes[0]!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(callRoute).toHaveBeenCalledTimes(3)
    expect(island.state().order).toEqual({ status: 'paid' })
    expect(stop).toHaveBeenCalledTimes(1)
    // A call that fails stops listening too.
    const failing = createIsland(data, {
      callRoute: vi.fn().mockResolvedValueOnce({ status: 'pending' }).mockRejectedValue(Object.assign(new Error('busy'), { status: 429 })),
      schedule: () => {},
      listen: (_address, changed) => {
        changes.push(changed)
        return stop
      },
      onError: () => {}
    })
    await failing.start()
    changes.at(-1)!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('keeps marked state in the browser and shares it with the page\'s other islands of that name', async () => {
    const kept = new Map<string, string>()
    const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }
    const state = { cart: { type: 'text', kept: true, initial: lit('') }, open: { type: 'boolean', initial: lit(false) } }
    const setter = islandOf([el('b', 'button', { type: 'button' }, [text('t', 'Add')], { events: click([{ action: 'setState', state: 'cart', value: ex('\'c-1\'') }, { action: 'toggleState', state: 'open' }]) })], state)
    const first = createIsland(setter, { storage })
    await first.start()
    await first.dispatch(0, 'click', { value: '', checked: false })
    expect(kept).toEqual(new Map([['shade.kept.cart', '"c-1"']]))
    // A page later: the island starts from what was kept once it is in the page (its first view is the server's).
    const next = createIsland({ ...setter, key: 'other' }, { storage })
    expect(next.state().cart).toBe('')
    await next.start()
    expect(next.state()).toMatchObject({ cart: 'c-1', open: false })
    // What was kept but doesn't fit is left alone.
    kept.set('shade.kept.cart', '42')
    const odd = createIsland({ ...setter, key: 'odd' }, { storage })
    await odd.start()
    expect(odd.state().cart).toBe('')
    // Without storage it lives as long as the page.
    const none = createIsland({ ...setter, key: 'none' }, { storage: null })
    await none.start()
    await none.dispatch(0, 'click', { value: '', checked: false })
    expect(none.state().cart).toBe('c-1')
  })

  it('keeps session state in session storage only, apart from the lasting kind, and shares it with the other islands of that name', async () => {
    const make = () => {
      const kept = new Map<string, string>()
      return { kept, storage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } }
    }
    const local = make()
    const session = make()
    const state = { street: { type: 'text', kept: 'session', initial: lit('') }, cart: { type: 'text', kept: true, initial: lit('') } }
    const setter = islandOf([el('b', 'button', { type: 'button' }, [text('t', 'Fill')], { events: click([{ action: 'setState', state: 'street', value: ex('\'Voorbeeldstraat\'') }, { action: 'setState', state: 'cart', value: ex('\'c-1\'') }]) })], state)
    const first = createIsland(setter, { storage: local.storage, sessionStorage: session.storage })
    await first.start()
    await first.dispatch(0, 'click', { value: '', checked: false })
    expect(session.kept).toEqual(new Map([['shade.kept.street', '"Voorbeeldstraat"']]))
    expect(local.kept).toEqual(new Map([['shade.kept.cart', '"c-1"']]))
    // The next page starts from the session's value; a closed browser (empty session storage) starts empty.
    const next = createIsland({ ...setter, key: 'other' }, { storage: local.storage, sessionStorage: session.storage })
    await next.start()
    expect(next.state()).toMatchObject({ street: 'Voorbeeldstraat', cart: 'c-1' })
    const afterClose = createIsland({ ...setter, key: 'closed' }, { storage: local.storage, sessionStorage: make().storage })
    await afterClose.start()
    expect(afterClose.state()).toMatchObject({ street: '', cart: 'c-1' })
  })

  it('searches the site into a list of search results, repeated like any list; an empty query empties it (C5c)', async () => {
    const data = islandOf([
      el('i', 'input', { type: 'search' }, undefined, { events: [{ on: 'input', actions: [{ action: 'setState', state: 'query', value: ex('event.value') }] }] }),
      el('b', 'button', { type: 'button' }, [text('s', 'Search')], { events: click([{ action: 'searchSite', query: ex('state.query'), results: 'results' }]) }),
      el('ul', 'ul', {}, [{ id: 'e', type: 'each', source: bound('state.results'), item: 'result', key: ex('result.url'), children: [el('li', 'li', {}, [el('a', 'a', { href: bound('result.url') }, [text('t', bound('result.title'))]), text('x', bound('result.excerpt'))])] } as TreeNode])
    ], { query: { type: 'text', initial: lit('') }, results: { type: 'list', items: 'searchResult', initial: lit([]) } })
    const search = vi.fn(async (query: string) => Array.from({ length: 30 }, (_, at) => ({ title: `${query} ${at}`, url: `/p${at}`, excerpt: 'found <b>' })))
    const island = createIsland(data, { search })
    await island.dispatch(0, 'input', { value: '  rope ', checked: false })
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(search).toHaveBeenCalledWith('rope')
    expect(island.state().results).toHaveLength(20)
    expect(toHtml(island.view())).toContain('<li><a href="/p0">rope 0</a>found &lt;b&gt;</li>')
    await island.dispatch(0, 'input', { value: ' ', checked: false })
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(search).toHaveBeenCalledTimes(1)
    expect(island.state().results).toEqual([])
    // A result that isn't one is refused, as any value that doesn't fit the state.
    const errors: IslandError[] = []
    await createIsland(data, { search: async () => [{ title: 'x', url: '/x' }] as never, onError: error => errors.push(error) }).dispatch(1, 'click', { value: '', checked: false })
    expect(errors).toEqual([])
    const bad = createIsland(data, { search: async () => [{ title: 'x', url: '/x' }] as never, onError: error => errors.push(error) })
    await bad.dispatch(0, 'input', { value: 'x', checked: false })
    await bad.dispatch(1, 'click', { value: '', checked: false })
    expect(errors).toEqual([{ island: 'ci', place: 'searchSite', code: 'type' }])
  })

  it('copies a text to the clipboard, saying copied or failed in a text state', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('s', 'Copy')], { events: click([{ action: 'copyText', text: ex('"SHADE-" + state.code'), status: 'status' }, { action: 'setState', state: 'code', value: ex('"done"') }]) })
    ], { code: { type: 'text', initial: lit('42') }, status: { type: 'text', initial: lit('') } })
    const copied: string[] = []
    const island = createIsland(data, {
      copy: async (text) => {
        copied.push(text)
      }
    })
    await island.dispatch(0, 'click', { value: '', checked: false })
    expect(copied).toEqual(['SHADE-42'])
    expect(island.state()).toMatchObject({ status: 'copied', code: 'done' })
    // Refused: the status says so, and the actions after it don't run.
    const refused = createIsland(data, {
      copy: async () => {
        throw new Error('denied')
      }
    })
    await refused.dispatch(0, 'click', { value: '', checked: false })
    expect(refused.state()).toMatchObject({ status: 'failed', code: '42' })
  })

  it('binds a toggle button\'s aria-pressed to state', () => {
    const data = islandOf([el('b', 'button', { 'type': 'button', 'aria-pressed': bound('state.on') }, [text('s', 'Business')])], { on: { type: 'text', initial: lit('true') } })
    expect(toHtml(createIsland(data).view())).toBe('<button type="button" aria-pressed="true">Business</button>')
  })

  it('asks the page to play an interaction of its own tree, from the element whose action ran (C7)', async () => {
    const data = islandOf([el('b', 'button', { type: 'button' }, [text('t', 'Open')], { events: click([{ action: 'playInteraction', interaction: 'open' }]) })], {}, { treeId: 'page-1' })
    const asked: unknown[] = []
    const from = { closest: () => ({ dispatchEvent: (event: CustomEvent) => asked.push(event.detail) }) } as unknown as Element
    await createIsland(data).dispatch(0, 'click', { value: '', checked: false }, from)
    expect(asked).toEqual([{ interaction: 'open', tree: 'page-1', from }])
  })

  it('reads who is signed in on load and signs out, keeping who in an account state; a step that goes otherwise stops the actions after it', async () => {
    const data = islandOf([
      el('p', 'p', {}, [text('t', bound('state.status'))], { events: [{ on: 'load', actions: [{ action: 'account', step: 'session', status: 'status', account: 'account' }] }] }),
      el('b', 'button', { type: 'button' }, [text('u', 'Sign out')], { events: click([{ action: 'account', step: 'signOut', status: 'status', account: 'account' }, { action: 'toggleState', state: 'after' }]) })
    ], { status: { type: 'text', initial: lit('') }, account: { type: 'account', initial: lit(null) }, after: { type: 'boolean', initial: lit(false) } })
    const steps: string[] = []
    let next: { status: 'signedIn' | 'signedOut' | 'failed', account?: { name: string, email: string } | null } = { status: 'signedIn', account: { name: 'Ann', email: 'ann@example.org' } }
    const island = createIsland(data, { account: async (step, fields) => (steps.push(`${step} ${JSON.stringify(fields)}`), next) })
    await island.start()
    expect(island.state()).toMatchObject({ status: 'signedIn', account: { name: 'Ann', email: 'ann@example.org' } })
    expect(toHtml(island.view())).toContain('>signedIn</p>')
    next = { status: 'signedOut', account: null }
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(island.state()).toMatchObject({ status: 'signedOut', account: null, after: true })
    // Not as asked: its status says so, and the actions after it don't run.
    next = { status: 'failed' }
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(island.state()).toMatchObject({ status: 'failed', after: true })
    expect(steps).toEqual(['session {}', 'signOut {}', 'signOut {}'])
  })

  it('loads the account action\'s code only for a step; when it doesn\'t load, the step fails like any action and is tried again next time', async () => {
    const data = islandOf([
      el('b', 'button', { type: 'button' }, [text('u', 'Sign out')], { events: click([{ action: 'account', step: 'signOut', status: 'status' }, { action: 'toggleState', state: 'after' }]) })
    ], { status: { type: 'text', initial: lit('') }, after: { type: 'boolean', initial: lit(false) } })
    vi.resetModules()
    vi.doMock('../src/account', () => {
      throw new Error('offline')
    })
    try {
      const { createIsland: fresh } = await import('../src/island.ts')
      const errors: IslandError[] = []
      const island = fresh(data, { account: async () => ({ status: 'signedOut' }), onError: error => errors.push(error) })
      await island.dispatch(0, 'click', { value: '', checked: false })
      expect(errors).toEqual([{ island: data.key, place: 'account', code: 'failed' }])
      expect(island.state()).toMatchObject({ status: '', after: false })
      vi.doUnmock('../src/account')
      await island.dispatch(0, 'click', { value: '', checked: false })
      expect(island.state()).toMatchObject({ status: 'signedOut', after: true })
    } finally {
      vi.doUnmock('../src/account')
      vi.resetModules()
    }
  })

  it('carries the account steps to the browser only with text status and account state', () => {
    const button = (action: unknown) => [el('b', 'button', { type: 'button' }, [text('t', 'Go')], { events: click([action]) })]
    const states = { status: { type: 'text', initial: lit('') }, account: { type: 'account', initial: lit(null) }, open: { type: 'boolean', initial: lit(false) } }
    const data = islandOf(button({ action: 'account', step: 'signOut', status: 'status', account: 'account' }), states)
    expect(JSON.stringify(data.template)).toContain(JSON.stringify({ action: 'account', step: 'signOut', status: 'status', account: 'account' }))
    expect(data.types.account).toEqual({ type: 'account' })
    const refused = (action: unknown) => resolvePage({ tree: tree({ id: 'ci', type: 'island', render: 'client', state: states, children: button(action) } as TreeNode), locale: 'en' }).issues.map(issue => issue.reason)
    expect(refused({ action: 'account', step: 'signOut', status: 'open' })).toContain('There is no text state open')
    expect(refused({ action: 'account', step: 'signOut', status: 'status', account: 'status' })).toContain('There is no account state status')
    expect(refused({ action: 'setState', state: 'account', value: ex('null') })).toContain('account keeps who is signed in')
  })

  it('runs load events once', async () => {
    const data = islandOf([el('p', 'p', {}, [text('t', bound('state.ready ? \'Ready\' : \'Waiting\''))], { events: [{ on: 'load', actions: [{ action: 'toggleState', state: 'ready' }] }] })], { ready: { type: 'boolean', initial: lit(false) } })
    const island = createIsland(data)
    await island.start()
    await island.start()
    expect(toHtml(island.view())).toBe('<p data-shade-on="0">Ready</p>')
  })

  it('loops over list state with keys, and shows the empty branch', async () => {
    const data = islandOf([
      el('ul', 'ul', {}, [{ id: 'e', type: 'each', source: bound('state.tags'), item: 'tag', index: 'position', key: ex('tag'), children: [el('li', 'li', {}, [text('t', bound('formatNumber(position + 1) + \'. \' + tag'))])], empty: [el('n', 'li', {}, [text('n', 'None')])] } as TreeNode]),
      el('b', 'button', { type: 'button' }, [text('c', 'Clear')], { events: click([{ action: 'setState', state: 'tags', value: ex('slice(state.tags, 0, 0)') }]) })
    ], { tags: { type: 'list', items: 'text', initial: lit(['a', 'b']) } })
    const island = createIsland(data)
    const view = island.view()
    expect(toHtml(view)).toBe('<ul><li>1. a</li><li>2. b</li></ul><button type="button" data-shade-on="0">Clear</button>')
    expect((view[0] as { children: { key?: string }[] }).children.map(child => child.key)).toEqual(['a', 'b'])
    await island.dispatch(0, 'click', { value: '', checked: false })
    expect(toHtml(island.view())).toContain('<ul><li>None</li></ul>')
  })

  it('gives a component in a live loop its live properties, and its slot content the scope around the instance', () => {
    const badge: LibraryComponent = {
      interface: { props: { label: { type: 'text', translatable: false }, tone: { type: 'text', translatable: false } }, slots: { extra: {} } },
      tree: tree(el('s', 'span', {}, [text('l', bound('props.label + \' (\' + props.tone + \')\'')), { id: 'x', type: 'slot', name: 'extra' } as TreeNode]))
    }
    const data = islandOf([{
      id: 'e',
      type: 'each',
      source: bound('state.tags'),
      item: 'tag',
      key: ex('tag'),
      children: [{ id: 'b', type: 'component', component: 'badge', props: { label: bound('upper(tag)'), tone: lit('calm') }, slots: { extra: [text('t', bound('\'/\' + tag'))] } } as TreeNode]
    } as TreeNode], { tags: { type: 'list', items: 'text', initial: lit(['a', 'b']) } }, { components: { badge } })
    expect(toHtml(createIsland(data).view())).toBe('<span>A (calm)/a</span><span>B (calm)/b</span>')
  })

  it('never writes an event handler attribute, even from island data that was tampered with', () => {
    const forged: ClientIslandData = {
      key: 'x',
      locale: 'en',
      state: { to: 'alert(1)' },
      types: { to: { type: 'text' } },
      template: [{
        kind: 'element',
        tag: 'a',
        attributes: { onclick: 'alert(1)', href: '/ok' },
        live: [{ name: 'onmouseover', spec: { kind: 'string' }, value: { live: ex('state.to') } }],
        children: [{ kind: 'text', text: 'x' }]
      }]
    }
    expect(toHtml(createIsland(forged, { onError: () => {} }).view())).toBe('<a href="/ok">x</a>')
  })

  it('sends a form with a challenge after solving the plugin proof of work, and fails without sending when it cannot', async () => {
    class FakeForm {
      elements = { namedItem: () => null, [Symbol.iterator]: function* () {} }
      reportValidity = () => true
      reset = vi.fn()
    }
    vi.stubGlobal('HTMLFormElement', FakeForm)
    vi.stubGlobal('HTMLInputElement', FakeForm)
    try {
      const data = islandOf([el('f', 'form', {}, [el('b', 'button', { type: 'submit' }, [text('s', 'Send')])], { events: [{ on: 'submit', actions: [{ action: 'callRoute', plugin: 'forms', route: '/send', method: 'POST', form: true, challenge: true, status: 'status' }] }] })], { status: { type: 'text', initial: lit('') } })
      const element = { closest: () => new FakeForm() } as unknown as Element
      const given = { algorithm: 'SHA-256', challenge: 'abc', salt: 's', signature: 'sig' }
      const callRoute = vi.fn(async (_plugin: string, route: string) => (route === '/challenge' ? given : null))
      const solveChallenge = vi.fn(async () => 'answer-base64')
      const island = createIsland(data, { callRoute, solveChallenge })
      await island.dispatch(0, 'submit', { value: '', checked: false }, element)
      expect(callRoute).toHaveBeenNthCalledWith(1, 'forms', '/challenge', { method: 'GET', baseUrl: '' })
      expect(solveChallenge).toHaveBeenCalledWith(given)
      expect(callRoute).toHaveBeenNthCalledWith(2, 'forms', '/send', expect.objectContaining({ method: 'POST', body: expect.objectContaining({ altcha: 'answer-base64' }) }))
      expect(island.state().status).toBe('done')

      // A challenge that can't be fetched, or solved, sends nothing.
      const unreachable = vi.fn(() => Promise.reject(Object.assign(new Error('down'), { status: 503 })))
      const failing = createIsland(data, { callRoute: unreachable, solveChallenge })
      await failing.dispatch(0, 'submit', { value: '', checked: false }, element)
      expect(failing.state().status).toBe('failed')
      expect(unreachable).toHaveBeenCalledTimes(1)
      const unsolvable = createIsland(data, { callRoute, solveChallenge: () => Promise.reject(new Error('too large')) })
      callRoute.mockClear()
      await unsolvable.dispatch(0, 'submit', { value: '', checked: false }, element)
      expect(unsolvable.state().status).toBe('failed')
      expect(callRoute).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('sends a form with a route call once at a time: a second send while the first is on its way does nothing', async () => {
    class FakeForm {
      elements = { namedItem: () => null, [Symbol.iterator]: function* () {} }
      reportValidity = () => true
      reset = vi.fn()
    }
    vi.stubGlobal('HTMLFormElement', FakeForm)
    vi.stubGlobal('HTMLInputElement', FakeForm)
    try {
      const data = islandOf([el('f', 'form', {}, [el('b', 'button', { type: 'submit' }, [text('s', 'Send')])], { events: [{ on: 'submit', actions: [{ action: 'callRoute', plugin: 'forms', route: '/send', method: 'POST', form: true, status: 'status' }] }] })], { status: { type: 'text', initial: lit('') } })
      const form = new FakeForm()
      const element = { closest: () => form } as unknown as Element
      let finish: (answer: null) => void = () => {}
      const callRoute = vi.fn(() => new Promise<null>((resolve) => {
        finish = resolve
      }))
      const island = createIsland(data, { callRoute })
      const first = island.dispatch(0, 'submit', { value: '', checked: false }, element)
      await island.dispatch(0, 'submit', { value: '', checked: false }, element)
      expect(callRoute).toHaveBeenCalledTimes(1)
      finish(null)
      await first
      expect(island.state().status).toBe('done')
      // Settled: the form can be sent again.
      const again = island.dispatch(0, 'submit', { value: '', checked: false }, element)
      expect(callRoute).toHaveBeenCalledTimes(2)
      finish(null)
      await again
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('stops: clears its waiting route call, stops listening to realtime updates and ignores a call still on its way', async () => {
    const data = islandOf([
      el('p', 'p', {}, [text('t', bound('state.order.status ?? \'\''))], { events: [{ on: 'load', actions: [{ action: 'callRoute', plugin: 'shop', route: '/status', method: 'GET', result: 'order', repeat: { every: 30, while: ex('state.order.status == \'pending\''), realtime: true } }] }] })
    ], { order: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/status' }, initial: lit(null) } })
    vi.useFakeTimers()
    try {
      const callRoute = vi.fn(async () => ({ status: 'pending' }))
      const stopListening = vi.fn()
      const island = createIsland(data, { callRoute, listen: () => stopListening })
      await island.start()
      expect(vi.getTimerCount()).toBe(1)
      island.stop()
      expect(vi.getTimerCount()).toBe(0)
      expect(stopListening).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(callRoute).toHaveBeenCalledTimes(1)
      // A call on its way when it stops changes nothing and schedules nothing.
      let answer: (value: unknown) => void = () => {}
      const slow = createIsland(data, { callRoute: () => new Promise((resolve) => {
        answer = resolve
      }), listen: () => stopListening })
      const starting = slow.start()
      slow.stop()
      answer({ status: 'pending' })
      await starting
      expect(slow.state().order).toBeNull()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('client island actions that fail, stop or fall back to the browser', () => {
  const press = { value: '', checked: false }
  /** An island with one button running these actions, and the errors it reports. */
  const button = (actions: unknown[], state: Record<string, unknown> = {}, options: IslandOptions = {}) => {
    const errors: IslandError[] = []
    const island = createIsland(islandOf([el('b', 'button', { type: 'button' }, [text('t', 'Go')], { events: click(actions) })], state), { onError: error => errors.push(error), ...options })
    return { island, errors }
  }
  const status = { status: { type: 'text', initial: lit('') } }
  const socket = { live: { type: 'socket', initial: lit(null) } }

  it.each([
    ['going nowhere', [{ action: 'navigate', to: bound('null') }], {}, { navigate: vi.fn() }, 'navigate', 'empty'],
    ['a route call on a page that can\'t call routes', [{ action: 'callRoute', plugin: 'shop', route: '/cart', method: 'GET' }], {}, {}, 'callRoute', 'context'],
    ['a challenge on a page that can\'t solve one', [{ action: 'callRoute', plugin: 'forms', route: '/send', method: 'POST', challenge: true }], {}, { callRoute: vi.fn(async () => null) }, 'callRoute', 'context'],
    ['a copy the browser refuses, without a status', [{ action: 'copyText', text: ex('\'x\'') }], {}, { copy: () => Promise.reject(new Error('denied')) }, 'copyText', 'failed'],
    ['sending on a socket that isn\'t open', [{ action: 'sendSocket', socket: 'live', type: 'refresh', data: {} }], socket, {}, 'sendSocket', 'structure']
  ] as const)('reports %s, and the actions after it don\'t run', async (_name, actions, state, options, place, code) => {
    const { island, errors } = button([...actions, { action: 'setState', state: 'after', value: ex('true') }], { ...state, after: { type: 'boolean', initial: lit(false) } }, options)
    await island.dispatch(0, 'click', press)
    expect(errors).toEqual([{ island: 'ci', place, code }])
    expect(island.state().after).toBe(false)
  })

  it('reports, from island data that was tampered with, a toggle of what isn\'t on/off and where in its expression an action failed', async () => {
    const forged = (action: unknown): ClientIslandData => ({
      key: 'x',
      locale: 'en',
      state: { name: 'Ann', count: 0, results: [] },
      types: { name: { type: 'text' }, count: { type: 'number' }, results: { type: 'list', items: 'searchResult' } },
      template: [{ kind: 'element', tag: 'button', attributes: {}, events: [{ on: 'click', actions: [action as never] }], children: [] }]
    })
    const errors: IslandError[] = []
    await createIsland(forged({ action: 'toggleState', state: 'name' }), { onError: error => errors.push(error) }).dispatch(0, 'click', press)
    await createIsland(forged({ action: 'setState', state: 'count', value: { live: ex('-\'a\' + 1') } }), { onError: error => errors.push(error) }).dispatch(0, 'click', press)
    expect(errors).toEqual([{ island: 'x', place: 'toggleState', code: 'type' }, { island: 'x', place: 'setState', code: 'type', path: 'left' }])
    // A search for what isn't text searches nothing; a copy of nothing copies empty text.
    const search = vi.fn(async () => [])
    const copy = vi.fn(async () => {})
    await createIsland(forged({ action: 'searchSite', query: { live: ex('42') }, results: 'results' }), { search, onError: error => errors.push(error) }).dispatch(0, 'click', press)
    await createIsland(forged({ action: 'copyText', text: { live: ex('null') } }), { copy, onError: error => errors.push(error) }).dispatch(0, 'click', press)
    expect(search).not.toHaveBeenCalled()
    expect(copy).toHaveBeenCalledWith('')
    expect(errors).toHaveLength(2)
  })

  it('runs nothing once stopped, also when an action stops it between two actions', async () => {
    const navigate = vi.fn()
    const { island } = button([{ action: 'navigate', to: bound('\'/a\'') }, { action: 'navigate', to: bound('\'/b\'') }], {}, { navigate: (url: string) => (navigate(url), island.stop()) })
    await island.dispatch(0, 'click', press)
    expect(navigate.mock.calls).toEqual([['/a']])
  })

  const failure = (status: number) => Object.assign(new Error('down'), { status })
  it.each<[string, unknown[], Record<string, unknown>, (halt: () => void) => IslandOptions, Record<string, unknown>]>([
    ['a search', [{ action: 'searchSite', query: ex('\'rope\''), results: 'results' }], { results: { type: 'list', items: 'searchResult', initial: lit([]) } }, halt => ({ search: async () => (halt(), [{ title: 'x', url: '/x', excerpt: '' }]) }), { results: [] }],
    ['a challenge being solved', [{ action: 'callRoute', plugin: 'forms', route: '/send', method: 'POST', challenge: true, status: 'status' }], status, halt => ({ callRoute: async (_plugin, route) => (route === '/challenge' ? null : halt()), solveChallenge: async () => (halt(), 'answer') }), { status: 'sending' }],
    ['a route call that fails', [{ action: 'callRoute', plugin: 'shop', route: '/cart', method: 'POST' }], {}, halt => ({ callRoute: async () => {
      halt()
      throw failure(503)
    } }), {}],
    ['an account step', [{ action: 'account', step: 'signOut', status: 'status' }], status, halt => ({ account: async () => (halt(), { status: 'signedOut' }) }), { status: 'sending' }],
    ['a copy', [{ action: 'copyText', text: ex('\'x\''), status: 'status' }], status, halt => ({ copy: async () => halt() }), { status: '' }],
    ['a copy that fails, without a status', [{ action: 'copyText', text: ex('\'x\'') }], {}, halt => ({ copy: async () => {
      halt()
      throw new Error('denied')
    } }), {}]
  ])('changes nothing and reports nothing when it stops during %s', async (_name, actions, state, options, expected) => {
    const made = button([...actions, { action: 'setState', state: 'after', value: ex('true') }], { ...state, after: { type: 'boolean', initial: lit(false) } }, options(() => made.island.stop()))
    await made.island.dispatch(0, 'click', press)
    expect(made.errors).toEqual([])
    expect(made.island.state()).toEqual({ ...expected, after: false })
  })

  it('takes no account step, and opens no socket, when it stops while their code loads', async () => {
    vi.stubGlobal('location', { href: 'http://localhost/' })
    try {
      const account = vi.fn(async () => ({ status: 'signedOut' as const }))
      const signing = button([{ action: 'account', step: 'signOut', status: 'status' }], status, { account })
      const signed = signing.island.dispatch(0, 'click', press)
      signing.island.stop()
      await signed
      expect(account).not.toHaveBeenCalled()
      const opened = vi.fn(() => ({ send: () => true, close: () => {} }))
      const listen = [{ action: 'listenSocket', plugin: 'chat', path: '/rooms', socket: 'live' }]
      const stopping = button(listen, socket, { socket: opened })
      const running = stopping.island.dispatch(0, 'click', press)
      stopping.island.stop()
      await running
      expect(opened).not.toHaveBeenCalled()
      // Listening twice keeps the one socket.
      const { island } = button(listen, socket, { socket: opened })
      await island.dispatch(0, 'click', press)
      await island.dispatch(0, 'click', press)
      expect(opened).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('ignores a realtime update that comes after it stopped', async () => {
    const data = islandOf([
      el('p', 'p', {}, [text('t', 'Order')], { events: [{ on: 'load', actions: [{ action: 'callRoute', plugin: 'shop', route: '/status', method: 'GET', result: 'order', repeat: { every: 30, while: ex('state.order.status == \'pending\''), realtime: true } }] }] })
    ], { order: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/status' }, initial: lit(null) } })
    const callRoute = vi.fn(async () => ({ status: 'pending' }))
    const changes: (() => void)[] = []
    const island = createIsland(data, { callRoute, schedule: () => {}, listen: (_address, changed) => (changes.push(changed), () => {}) })
    await island.start()
    island.stop()
    changes[0]!()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(callRoute).toHaveBeenCalledTimes(1)
  })

  it('keeps an answer of nothing as null', async () => {
    const answers: unknown[] = [{ items: 1 }, undefined]
    const { island } = button([{ action: 'callRoute', plugin: 'shop', route: '/cart', method: 'GET', result: 'cart' }], { cart: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/cart' }, initial: lit(null) } }, { callRoute: async () => answers.shift() })
    await island.dispatch(0, 'click', press)
    expect(island.state().cart).toEqual({ items: 1 })
    await island.dispatch(0, 'click', press)
    expect(island.state().cart).toBeNull()
  })

  it('falls back to the browser\'s own navigation, clipboard, account API, search and realtime updates', async () => {
    const assign = vi.fn()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('location', { assign, origin: 'https://example.org', pathname: '/', href: 'https://example.org/', search: '', hash: '' })
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    vi.stubGlobal('EventSource', undefined)
    try {
      const going = button([{ action: 'navigate', to: bound('\'/next\'') }])
      await going.island.dispatch(0, 'click', press)
      expect(assign).toHaveBeenCalledWith('/next')
      const copying = button([{ action: 'copyText', text: ex('\'SHADE\''), status: 'status' }], status)
      await copying.island.dispatch(0, 'click', press)
      expect(writeText).toHaveBeenCalledWith('SHADE')
      expect(copying.island.state().status).toBe('copied')
      const asking = button([{ action: 'account', step: 'session', status: 'status' }], status)
      await asking.island.dispatch(0, 'click', press)
      expect(asking.island.state().status).toBe('unavailable')
      // Without a Pagefind index (as here) the search fails like any action.
      const searching = button([{ action: 'searchSite', query: ex('\'rope\''), results: 'results' }], { results: { type: 'list', items: 'searchResult', initial: lit([]) } })
      await searching.island.dispatch(0, 'click', press)
      expect(searching.errors).toEqual([{ island: 'ci', place: 'searchSite', code: 'failed' }])
      // Without EventSource it listens to nothing; the repeat still asks.
      const waits: (() => void)[] = []
      const repeating = button([{ action: 'callRoute', plugin: 'shop', route: '/status', method: 'GET', result: 'order', repeat: { every: 30, while: ex('true'), realtime: true } }], { order: { type: 'answer', route: { plugin: 'shop', method: 'GET', route: '/status' }, initial: lit(null) } }, { callRoute: async () => ({ status: 'pending' }), schedule: run => void waits.push(run) })
      await repeating.island.dispatch(0, 'click', press)
      expect(waits).toHaveLength(1)
      expect(repeating.errors).toEqual([])
      repeating.island.stop()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
