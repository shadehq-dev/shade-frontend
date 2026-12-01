/*
 * A copy of `@shadestack/client/live`, which `@shadestack/render` cannot import (the client depends on it for its own entries): `test/scripts/copies.test.ts` holds the two equal.
 *
 * What a page hears live from a plugin's visitor routes, in the browser, framework-free (decision 0016: the kit knows no
 * plugin): the route's server-sent events (`listenForChanges`) and a plugin's WebSocket route of the account API
 * (`/api/v1/account/<plugin><path>`, opened with the visitor's cookies by `openSocket`). The islands' runtime and the
 * plugins' client packages use the same code. Neither touches a browser API until it is called, and where there is no
 * `EventSource` or `WebSocket` (a server, an old browser) they listen to nothing.
 *
 * The socket comes back by itself after it drops, waiting 1 s, then twice as long each time up to 30 s, with a
 * little jitter so a restarted container is not met by every page at once. It does not come back when the plugin or
 * SHADE has said no (a message it refused, a lost ability or a switched-off feature), and gives up after
 * `MAX_ATTEMPTS` tries in a row that never opened. Messages are JSON `{ type, data }` text, as the server's.
 */

/** What a socket state's `status` says. */
export type SocketStatus = 'connecting' | 'open' | 'closed' | 'failed'

/** How long `listenForChanges` waits before it opens a stream the browser gave up on again: doubling up to the maximum. */
const FIRST_RETRY_MS = 500
const MAX_RETRY_MS = 10_000
/** Failures in a row, none of them followed by an open, after which `listenForChanges` stops trying. */
const MAX_RETRIES = 20

/**
 * A route's realtime updates as server-sent events (decision 0014 point 11), with the visitor's cookies. Each `changed`
 * event only says "ask again", never what changed: the route's own check decides what the page sees. The browser
 * reconnects by itself after a dropped stream; once it is back, something may have changed meanwhile. When the browser
 * gives up on the stream (the server answered something other than a stream, such as a 502 or 503 while a container
 * restarts), it is opened again after about 500 ms, then twice as long each time up to 10 s (each wait drawn from half
 * to one and a half times that, so pages do not all return together), starting over once it opens, and it gives up after
 * 20 failures in a row. Returns the function that stops listening.
 */
export function listenForChanges(address: string, changed: () => void): () => void {
  const Source = globalThis.EventSource as typeof EventSource | undefined
  if (!Source) return () => {}
  let source: EventSource | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let wait = FIRST_RETRY_MS
  let failures = 0
  // True once the stream has been open or has failed: the next time it opens, the page asks again.
  let behind = false
  const connect = () => {
    const current = new Source(address, { withCredentials: true })
    source = current
    current.addEventListener('changed', () => changed())
    current.addEventListener('open', () => {
      wait = FIRST_RETRY_MS
      failures = 0
      if (behind) changed()
      behind = true
    })
    current.addEventListener('error', () => {
      behind = true
      // Still connecting: the browser tries again by itself. Closed: it will not.
      if (stopped || current.readyState !== 2) return
      current.close()
      if (++failures >= MAX_RETRIES) return
      timer = setTimeout(connect, wait * (0.5 + Math.random()))
      wait = Math.min(MAX_RETRY_MS, wait * 2)
    })
  }
  connect()
  return () => {
    stopped = true
    clearTimeout(timer)
    source?.close()
  }
}

/** What a page hears of a connection. */
export interface SocketEvents {
  status: (status: SocketStatus) => void
  /** A message came: its type (its data is the plugin's and not bound into the island, see `listenSocket`). */
  message: (type: string) => void
}

export interface SocketLink {
  /** Sends text on the open connection; false when it is not open. */
  send: (text: string) => boolean
  /** Ends the connection for good, with no reconnecting. */
  close: () => void
}

/** The close codes after which it does not come back: the end the plugin chose, a refused message, a lost right, a switch off. */
const FINAL = new Set([1000, 1003, 1007, 1008, 1009, 4403, 4404])
const FIRST_WAIT_MS = 1000
const MAX_WAIT_MS = 30_000
/** Tries in a row that never opened before it says `failed`. */
export const MAX_ATTEMPTS = 8

/** How long to wait before the `attempt`th try (from 1), with jitter in `[0.5, 1)` of the step. */
export function backoff(attempt: number, random: () => number = Math.random): number {
  return Math.round(Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (attempt - 1)) * (0.5 + random() / 2))
}

/** A plugin socket's address: `ws://` or `wss://` as the account API's, the path's `:params` filled in. */
export function socketAddress(base: string, plugin: string, path: string, params: Readonly<Record<string, unknown>>): string {
  const filled = path.replace(/\/:([A-Za-z][A-Za-z0-9]*)/g, (_, name: string) => `/${encodeURIComponent(String(params[name] ?? ''))}`)
  const url = new URL(`${base}/api/v1/account/${plugin}${filled}`, globalThis.location?.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

export function openSocket(address: string, events: SocketEvents, options: { schedule?: (run: () => void, ms: number) => () => void } = {}): SocketLink {
  const Socket = globalThis.WebSocket as typeof WebSocket | undefined
  const schedule = options.schedule ?? ((run, ms) => {
    const timer = setTimeout(run, ms)
    return () => clearTimeout(timer)
  })
  let socket: WebSocket | null = null
  let cancel: (() => void) | null = null
  let ended = false
  let attempts = 0
  const connect = () => {
    cancel = null
    events.status('connecting')
    const current = new Socket!(address)
    socket = current
    let opened = false
    current.addEventListener('open', () => {
      opened = true
      attempts = 0
      events.status('open')
    })
    current.addEventListener('message', (event) => {
      try {
        const body: unknown = JSON.parse(String(event.data))
        const type = body && typeof body === 'object' ? (body as { type?: unknown }).type : undefined
        if (typeof type === 'string') events.message(type)
      } catch {
        // Not a message of the protocol: nothing is told.
      }
    })
    current.addEventListener('close', (event) => {
      if (ended || socket !== current) return
      socket = null
      if (FINAL.has(event.code)) {
        events.status(event.code === 1000 ? 'closed' : 'failed')
        return
      }
      if (!opened) attempts++
      if (attempts >= MAX_ATTEMPTS) {
        events.status('failed')
        return
      }
      events.status('connecting')
      cancel = schedule(connect, backoff(Math.max(attempts, 1)))
    })
  }
  if (!Socket) {
    // Nothing to open (a server, an old browser): the page shows what it was given.
    events.status('failed')
    return { send: () => false, close: () => {} }
  }
  connect()
  return {
    send: (text) => {
      if (socket?.readyState !== 1) return false
      socket.send(text)
      return true
    },
    close: () => {
      ended = true
      cancel?.()
      socket?.close(1000)
      socket = null
    }
  }
}
