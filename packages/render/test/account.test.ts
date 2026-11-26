import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AccountStep } from '@shadestack/tree'
import { accountLink, accountStep, forgetAccountLink, type AccountAnswer } from '../src/account.ts'

/*
 * The account action's client (decision 0010, layout plan step 2): SHADE's own account routes on a fixed list, the
 * visitor's cookie, each answer turned into a status, an email link's token read once and taken off the address bar.
 */

const API = 'https://api.example'

/** A `fetch` that answers each path with a status and a body, and keeps what was asked. */
function stubFetch(answers: Record<string, [number, unknown?]>) {
  const asked: { url: string, method: string, body: unknown, credentials: string | undefined }[] = []
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    asked.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined, credentials: init.credentials })
    const [status, body] = answers[url.slice(`${API}/api/v1/account`.length)] ?? [500]
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetch)
  return asked
}

/** A page at `address`, its history kept. */
function openPage(address: string) {
  const url = new URL(address)
  const replaced: string[] = []
  vi.stubGlobal('location', { origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash })
  vi.stubGlobal('history', { replaceState: (_state: unknown, _title: string, to: string) => replaced.push(to) })
  forgetAccountLink()
  return replaced
}

afterEach(() => {
  vi.unstubAllGlobals()
  forgetAccountLink()
})

describe('the account action in the browser', () => {
  it('reads who is signed in, their name and email only, with the visitor\'s cookie', async () => {
    openPage('https://site.example/account')
    const asked = stubFetch({ '/session': [200, { account: { name: 'Ann', email: 'ann@example.org', role: 'x' } }] })
    expect(await accountStep(API, 'session', {})).toEqual({ status: 'signedIn', account: { name: 'Ann', email: 'ann@example.org' } })
    expect(asked).toEqual([{ url: `${API}/api/v1/account/session`, method: 'GET', body: undefined, credentials: 'include' }])
    stubFetch({ '/session': [200, { account: null }] })
    expect(await accountStep(API, 'session', {})).toEqual({ status: 'signedOut', account: null })
    // Accounts switched off: the account API answers 404.
    stubFetch({ '/session': [404] })
    expect(await accountStep(API, 'session', {})).toEqual({ status: 'unavailable', account: null })
  })

  it('takes an email link\'s token off the address bar at once, and gives it only to its own step', async () => {
    const replaced = openPage('https://site.example/en/account?ref=mail#confirm=abc123')
    const asked = stubFetch({ '/confirm': [200, {}], '/session': [200, { account: { name: 'Ann', email: 'ann@example.org' } }] })
    expect(await accountStep(API, 'session', {})).toEqual({ status: 'confirmLink' })
    expect(replaced).toEqual(['/en/account?ref=mail'])
    // The reset step can't use a confirmation's token.
    expect(await accountStep(API, 'resetPassword', { password: 'a-new-password' })).toEqual({ status: 'linkExpired' })
    expect(asked).toEqual([])
    // Confirming sends the token with the sign-up password, then reads who is signed in; the token is gone after.
    expect(await accountStep(API, 'confirm', { password: 'my-password' })).toEqual({ status: 'confirmed', account: { name: 'Ann', email: 'ann@example.org' } })
    expect(asked[0]).toMatchObject({ url: `${API}/api/v1/account/confirm`, method: 'POST', body: { token: 'abc123', password: 'my-password' } })
    expect(accountLink()).toBeNull()
  })

  it('leaves the query alone: a `?token=` or `?error=` is the page\'s own, not an email link (a preview)', async () => {
    const replaced = openPage('https://site.example/preview?token=abc&error=x')
    const asked = stubFetch({ '/session': [200, { account: { name: 'Ann', email: 'ann@example.org' } }] })
    expect(await accountStep(API, 'session', {})).toEqual({ status: 'signedIn', account: { name: 'Ann', email: 'ann@example.org' } })
    expect(asked.map(call => call.url)).toEqual([`${API}/api/v1/account/session`])
    expect(replaced).toEqual([])
    expect(accountLink()).toBeNull()
  })

  it('turns each refusal into a status a page can show', async () => {
    openPage('https://site.example/account')
    stubFetch({ '/sign-in': [403, { error: { code: 'FORBIDDEN', key: 'accounts.errors.notConfirmed' } }] })
    expect(await accountStep(API, 'signIn', { email: 'a@example.org', password: 'x' })).toEqual({ status: 'notConfirmed' })
    stubFetch({ '/sign-in': [401, { error: { code: 'UNAUTHORIZED', key: 'accounts.errors.passwordWrong' } }] })
    expect(await accountStep(API, 'signIn', { email: 'a@example.org', password: 'x' })).toEqual({ status: 'wrong' })
    stubFetch({ '/sign-in': [429] })
    expect(await accountStep(API, 'signIn', { email: 'a@example.org', password: 'x' })).toEqual({ status: 'tooMany' })
    // Signing up never says whether the address has an account: its owner gets a link to choose a password instead.
    stubFetch({ '/sign-up': [422, { error: { code: 'VALIDATION', key: 'accounts.errors.passwordLength' } }] })
    expect(await accountStep(API, 'signUp', { fullName: 'A', email: 'a@example.org', password: 'x' })).toEqual({ status: 'tooShort' })
    stubFetch({ '/delete': [401, { error: { code: 'UNAUTHORIZED', key: 'accounts.errors.passwordWrong' } }] })
    expect(await accountStep(API, 'deleteAccount', { password: 'x' })).toEqual({ status: 'wrong' })
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    expect(await accountStep(API, 'signOut', {})).toEqual({ status: 'failed' })
  })

  it('links emails back to this page, and says a reset link was sent whether the address has an account or not', async () => {
    openPage('https://site.example/nl/account/')
    const asked = stubFetch({ '/sign-up': [200, {}], '/password-reset': [200, {}] })
    expect(await accountStep(API, 'signUp', { fullName: 'Ann', email: 'ann@example.org', password: 'een-lang-wachtwoord' })).toEqual({ status: 'checkEmail' })
    expect(await accountStep(API, 'forgotPassword', { email: 'nobody@example.org' })).toEqual({ status: 'linkSent' })
    expect(asked.map(call => call.body)).toEqual([
      { name: 'Ann', email: 'ann@example.org', password: 'een-lang-wachtwoord', back: 'https://site.example/nl/account' },
      { email: 'nobody@example.org', back: 'https://site.example/nl/account' }
    ])
  })

  const ANN = { account: { name: 'Ann', email: 'ann@example.org' } }
  const answers: { name: string, address?: string, step: AccountStep, fields?: Record<string, string>, routes: Record<string, [number, unknown?]>, expected: AccountAnswer, asked?: { path: string, body?: unknown }[] }[] = [
    { name: 'a session that fails', step: 'session', routes: { '/session': [500] }, expected: { status: 'failed' } },
    { name: 'a session that is not JSON', step: 'session', routes: { '/session': [200] }, expected: { status: 'signedOut', account: null } },
    { name: 'a session with an account that is not an object', step: 'session', routes: { '/session': [200, { account: 'ann' }] }, expected: { status: 'signedOut', account: null } },
    { name: 'a session with a name and email that are not strings', step: 'session', routes: { '/session': [200, { account: { name: 1, email: null } }] }, expected: { status: 'signedIn', account: { name: '', email: '' } } },
    { name: 'a reset link on opening', address: 'https://site.example/account#reset=r1', step: 'session', routes: {}, expected: { status: 'resetLink' } },
    { name: 'a sign-in, then who is signed in', step: 'signIn', fields: { email: 'ann@example.org', password: 'pw' }, routes: { '/sign-in': [200, {}], '/session': [200, ANN] }, expected: { status: 'signedIn', ...ANN }, asked: [{ path: '/sign-in', body: { email: 'ann@example.org', password: 'pw' } }, { path: '/session' }] },
    { name: 'a sign-in with no fields', step: 'signIn', routes: { '/sign-in': [401] }, expected: { status: 'wrong' }, asked: [{ path: '/sign-in', body: { email: '', password: '' } }] },
    { name: 'a sign-in with accounts switched off', step: 'signIn', routes: { '/sign-in': [404] }, expected: { status: 'unavailable' } },
    { name: 'a sign-up with no fields and an error without a key', step: 'signUp', routes: { '/sign-up': [500, { error: {} }] }, expected: { status: 'failed' }, asked: [{ path: '/sign-up', body: { name: '', email: '', password: '', back: 'https://site.example/account' } }] },
    { name: 'a sign-up that is refused too often', step: 'signUp', routes: { '/sign-up': [429] }, expected: { status: 'tooMany' } },
    { name: 'a sign-out', step: 'signOut', routes: { '/sign-out': [200] }, expected: { status: 'signedOut', account: null }, asked: [{ path: '/sign-out', body: {} }] },
    { name: 'a sign-out with accounts switched off', step: 'signOut', routes: { '/sign-out': [404] }, expected: { status: 'unavailable' } },
    { name: 'a sign-out that fails', step: 'signOut', routes: { '/sign-out': [500] }, expected: { status: 'failed' } },
    { name: 'a reset link asked for too often', step: 'forgotPassword', routes: { '/password-reset': [429] }, expected: { status: 'tooMany' }, asked: [{ path: '/password-reset', body: { email: '', back: 'https://site.example/account' } }] },
    { name: 'a reset with no link', step: 'resetPassword', fields: { password: 'pw' }, routes: {}, expected: { status: 'linkExpired' }, asked: [] },
    { name: 'a reset', address: 'https://site.example/account#reset=r1', step: 'resetPassword', fields: { password: 'pw' }, routes: { '/password-reset/confirm': [200] }, expected: { status: 'passwordChanged' }, asked: [{ path: '/password-reset/confirm', body: { token: 'r1', password: 'pw' } }] },
    { name: 'a reset with no password and an expired token', address: 'https://site.example/account#reset=r1', step: 'resetPassword', routes: { '/password-reset/confirm': [400] }, expected: { status: 'linkExpired' }, asked: [{ path: '/password-reset/confirm', body: { token: 'r1', password: '' } }] },
    { name: 'a reset with accounts switched off', address: 'https://site.example/account#reset=r1', step: 'resetPassword', routes: { '/password-reset/confirm': [404] }, expected: { status: 'unavailable' } },
    { name: 'a confirmation with no link', step: 'confirm', fields: { password: 'pw' }, routes: {}, expected: { status: 'linkExpired' }, asked: [] },
    { name: 'a confirmation with the wrong password', address: 'https://site.example/account#confirm=c1', step: 'confirm', routes: { '/confirm': [401] }, expected: { status: 'wrong' }, asked: [{ path: '/confirm', body: { token: 'c1', password: '' } }] },
    { name: 'a confirmation with an expired token', address: 'https://site.example/account#confirm=c1', step: 'confirm', fields: { password: 'pw' }, routes: { '/confirm': [400] }, expected: { status: 'linkExpired' } },
    { name: 'a confirmation refused too often', address: 'https://site.example/account#confirm=c1', step: 'confirm', fields: { password: 'pw' }, routes: { '/confirm': [429] }, expected: { status: 'tooMany' } },
    { name: 'a confirmation whose session then fails', address: 'https://site.example/account#confirm=c1', step: 'confirm', fields: { password: 'pw' }, routes: { '/confirm': [200], '/session': [500] }, expected: { status: 'confirmed' } },
    { name: 'a confirmation with accounts then switched off', address: 'https://site.example/account#confirm=c1', step: 'confirm', fields: { password: 'pw' }, routes: { '/confirm': [200], '/session': [404] }, expected: { status: 'confirmed', account: null } },
    { name: 'a deletion', step: 'deleteAccount', fields: { password: 'pw' }, routes: { '/delete': [200] }, expected: { status: 'deleted', account: null }, asked: [{ path: '/delete', body: { password: 'pw' } }] },
    { name: 'a deletion with no password', step: 'deleteAccount', routes: { '/delete': [429] }, expected: { status: 'tooMany' }, asked: [{ path: '/delete', body: { password: '' } }] },
    { name: 'a download of the data, with no page to save it on', step: 'downloadData', routes: { '/data': [200, { name: 'Ann' }] }, expected: { status: 'downloaded' }, asked: [{ path: '/data' }] },
    { name: 'a download with accounts switched off', step: 'downloadData', routes: { '/data': [404] }, expected: { status: 'unavailable' } },
    { name: 'a download that fails', step: 'downloadData', routes: { '/data': [500] }, expected: { status: 'failed' } },
    { name: 'a download whose data is not JSON', step: 'downloadData', routes: { '/data': [200] }, expected: { status: 'failed' } }
  ]

  it.each(answers)('answers $name', async ({ address, step, fields, routes, expected, asked }) => {
    openPage(address ?? 'https://site.example/account')
    const calls = stubFetch(routes)
    expect(await accountStep(API, step, fields ?? {})).toEqual(expected)
    if (asked) {
      expect(calls.map(call => ({ path: call.url.slice(`${API}/api/v1/account`.length), method: call.method, ...(call.body === undefined ? {} : { body: call.body }) })))
        .toEqual(asked.map(call => ({ method: call.body === undefined ? 'GET' : 'POST', ...call })))
    }
  })

  it('forgets a used reset link, and keeps one a reset could not use', async () => {
    openPage('https://site.example/account#reset=r1')
    stubFetch({ '/password-reset/confirm': [400] })
    expect(await accountStep(API, 'resetPassword', { password: 'pw' })).toEqual({ status: 'linkExpired' })
    expect(accountLink()).toEqual({ kind: 'reset', token: 'r1' })
    stubFetch({ '/password-reset/confirm': [200] })
    expect(await accountStep(API, 'resetPassword', { password: 'pw' })).toEqual({ status: 'passwordChanged' })
    expect(accountLink()).toBeNull()
  })

  it('saves the visitor\'s data as a file on the page', async () => {
    openPage('https://site.example/account')
    stubFetch({ '/data': [200, { name: 'Ann' }] })
    const file = { href: '', download: '', click: vi.fn() }
    vi.stubGlobal('document', { createElement: vi.fn(() => file) })
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:data')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    expect(await accountStep(API, 'downloadData', {})).toEqual({ status: 'downloaded' })
    expect(file).toMatchObject({ href: 'blob:data', download: 'my-data.json' })
    expect(file.click).toHaveBeenCalledOnce()
    expect(await (created.mock.calls[0]![0] as Blob).text()).toBe(JSON.stringify({ name: 'Ann' }, null, 2))
    vi.restoreAllMocks()
  })

  it('links emails back to nowhere on a page with no address', async () => {
    forgetAccountLink()
    const asked = stubFetch({ '/password-reset': [200] })
    expect(await accountStep(API, 'forgotPassword', { email: 'ann@example.org' })).toEqual({ status: 'linkSent' })
    expect(asked[0]!.body).toEqual({ email: 'ann@example.org', back: '' })
  })

  it('reaches only SHADE\'s own account routes', async () => {
    openPage('https://site.example/account#reset=r1')
    const asked = stubFetch({})
    for (const step of ['session', 'signIn', 'signUp', 'signOut', 'forgotPassword', 'resetPassword', 'confirm', 'deleteAccount', 'downloadData'] as const) {
      await accountStep(API, step, { name: 'A', email: 'a@example.org', password: 'x' })
    }
    expect(new Set(asked.map(call => call.url))).toEqual(new Set([
      '/password-reset/confirm', '/sign-in', '/sign-up', '/sign-out', '/password-reset', '/delete', '/data'
    ].map(path => `${API}/api/v1/account${path}`)))
    expect(asked.every(call => call.credentials === 'include')).toBe(true)
  })
})
