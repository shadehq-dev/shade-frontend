import { afterEach, describe, expect, it, vi } from 'vitest'
import { backoff, listenForChanges, MAX_ATTEMPTS, openSocket, socketAddress, type SocketEvents } from '../src/live.ts'

/** A WebSocket the test drives. */
class FakeSocket extends EventTarget {
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  closedWith: number | undefined
  readonly url: string
  constructor(url: string) {
    super()
    this.url = url
    FakeSocket.all.push(this)
  }

  send(text: string) {
    this.sent.push(text)
  }

  close(code?: number) {
    this.closedWith = code
  }

  open() {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }

  say(body: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(body) }))
  }

  drop(code: number) {
    this.readyState = 3
    this.dispatchEvent(Object.assign(new Event('close'), { code }))
  }
}

/** An EventSource the test drives. */
class FakeSource extends EventTarget {
  static all: FakeSource[] = []
  closed = false
  /** 0 connecting, 1 open, 2 closed, as an EventSource's. */
  readyState = 0
  readonly url: string
  readonly init: EventSourceInit
  constructor(url: string, init: EventSourceInit) {
    super()
    this.url = url
    this.init = init
    FakeSource.all.push(this)
  }

  close() {
    this.closed = true
    this.readyState = 2
  }

  /** The browser gave up: the server answered with something that is no stream (a 502, a 503). */
  refused() {
    this.readyState = 2
    this.dispatchEvent(new Event('error'))
  }
}

afterEach(() => {
  FakeSocket.all = []
  FakeSource.all = []
  vi.unstubAllGlobals()
})

describe('listenForChanges', () => {
  it('opens the route\'s event stream with the visitor\'s cookies, asks again on each change and when the stream is back', () => {
    vi.stubGlobal('EventSource', FakeSource)
    const changed = vi.fn()
    const stop = listenForChanges('https://x.test/api/v1/account/shop/order-status?id=1', changed)
    const source = FakeSource.all[0]!
    expect(source.url).toBe('https://x.test/api/v1/account/shop/order-status?id=1')
    expect(source.init).toEqual({ withCredentials: true })
    source.dispatchEvent(new Event('open'))
    expect(changed).not.toHaveBeenCalled()
    source.dispatchEvent(new Event('changed'))
    expect(changed).toHaveBeenCalledTimes(1)
    source.dispatchEvent(new Event('open'))
    expect(changed).toHaveBeenCalledTimes(2)
    stop()
    expect(source.closed).toBe(true)
  })

  it('opens the stream again after the browser gave up on it, waiting 500 ms and then twice as long up to 10 s, and asks again once it is back', () => {
    vi.stubGlobal('EventSource', FakeSource)
    const changed = vi.fn()
    const waits: number[] = []
    const runs: (() => void)[] = []
    listenForChanges('/x', changed, { schedule: (run, ms) => {
      waits.push(ms)
      runs.push(run)
      return () => {}
    } })
    FakeSource.all[0]!.dispatchEvent(new Event('open'))
    // A 502 as the container restarts: closed for good by the browser, so it is opened again.
    FakeSource.all[0]!.refused()
    expect(waits).toEqual([500])
    runs.shift()!()
    expect(FakeSource.all).toHaveLength(2)
    FakeSource.all[1]!.refused()
    runs.shift()!()
    FakeSource.all[2]!.refused()
    runs.shift()!()
    expect(waits).toEqual([500, 1000, 2000])
    expect(changed).not.toHaveBeenCalled()
    // Back: the page asks again, and the wait starts over.
    FakeSource.all[3]!.dispatchEvent(new Event('open'))
    expect(changed).toHaveBeenCalledTimes(1)
    FakeSource.all[3]!.refused()
    expect(waits.at(-1)).toBe(500)
    for (let i = 0; i < 8; i++) {
      runs.shift()!()
      FakeSource.all.at(-1)!.refused()
    }
    expect(Math.max(...waits)).toBe(10_000)
  })

  it('asks again when the stream opens after a failure that came before it ever opened', () => {
    vi.stubGlobal('EventSource', FakeSource)
    const changed = vi.fn()
    const runs: (() => void)[] = []
    listenForChanges('/x', changed, { schedule: (run) => {
      runs.push(run)
      return () => {}
    } })
    FakeSource.all[0]!.refused()
    runs.shift()!()
    FakeSource.all[1]!.dispatchEvent(new Event('open'))
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('leaves a stream the browser is retrying by itself alone, and stops for good when told to', () => {
    vi.stubGlobal('EventSource', FakeSource)
    const waits: number[] = []
    const cancelled = vi.fn()
    const stop = listenForChanges('/x', vi.fn(), { schedule: (_run, ms) => {
      waits.push(ms)
      return cancelled
    } })
    // Still connecting after a dropped stream: the browser's own retry.
    FakeSource.all[0]!.dispatchEvent(new Event('error'))
    expect(waits).toEqual([])
    FakeSource.all[0]!.refused()
    expect(waits).toEqual([500])
    stop()
    expect(cancelled).toHaveBeenCalled()
    // A stream refused after stopping is not opened again.
    FakeSource.all[0]!.refused()
    expect(FakeSource.all).toHaveLength(1)
  })

  it('listens to nothing without EventSource (a server, an old browser)', () => {
    vi.stubGlobal('EventSource', undefined)
    const changed = vi.fn()
    expect(() => listenForChanges('/x', changed)()).not.toThrow()
    expect(changed).not.toHaveBeenCalled()
  })
})

describe('socketAddress and backoff', () => {
  it('turns the account API address into a ws address with the path\'s parameters filled in and encoded', () => {
    expect(socketAddress('https://api.example.org', 'chat', '/rooms/:room/live', { room: 'a b' })).toBe('wss://api.example.org/api/v1/account/chat/rooms/a%20b/live')
    expect(socketAddress('http://localhost:4000', 'chat', '/live', {})).toBe('ws://localhost:4000/api/v1/account/chat/live')
  })

  it('waits twice as long each time, up to 30 seconds, with jitter below the step', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(attempt => backoff(attempt, () => 1))).toEqual([1000, 2000, 4000, 8000, 16_000, 30_000, 30_000])
    expect(backoff(3, () => 0)).toBe(2000)
  })
})

describe('openSocket', () => {
  function open() {
    vi.stubGlobal('WebSocket', FakeSocket)
    const events: SocketEvents = { status: vi.fn(), message: vi.fn() }
    const waits: { run: () => void, ms: number }[] = []
    const schedule = (run: () => void, ms: number) => {
      waits.push({ run, ms })
      return () => {}
    }
    const link = openSocket('ws://x/live', events, { schedule })
    return { events, waits, link }
  }

  it('reports messages by type, ignores what is not the protocol and sends only while open', () => {
    const { events, link } = open()
    expect(link.send('{}')).toBe(false)
    FakeSocket.all[0]!.open()
    FakeSocket.all[0]!.say({ type: 'changed', data: { day: '2026-11-18' } })
    FakeSocket.all[0]!.say({ nope: true })
    expect(events.message).toHaveBeenCalledTimes(1)
    expect(events.message).toHaveBeenCalledWith('changed')
    expect(link.send('{"type":"refresh"}')).toBe(true)
    expect(FakeSocket.all[0]!.sent).toEqual(['{"type":"refresh"}'])
  })

  it('comes back after a drop, waiting longer each time it never opened, and says failed after the last try', () => {
    const { events, waits } = open()
    FakeSocket.all[0]!.open()
    FakeSocket.all[0]!.drop(1006)
    expect(events.status).toHaveBeenLastCalledWith('connecting')
    expect(waits).toHaveLength(1)
    waits.shift()!.run()
    expect(FakeSocket.all).toHaveLength(2)
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      FakeSocket.all.at(-1)!.drop(1006)
      expect(waits).toHaveLength(1)
      waits.shift()!.run()
    }
    FakeSocket.all.at(-1)!.drop(1006)
    expect(events.status).toHaveBeenLastCalledWith('failed')
    expect(waits).toHaveLength(0)
  })

  it('does not come back when it was refused or ended on purpose, and ends for good on close()', () => {
    const refused = open()
    refused.link.close()
    expect(FakeSocket.all[0]!.closedWith).toBe(1000)
    FakeSocket.all[0]!.drop(1006)
    expect(refused.waits).toHaveLength(0)
    const lost = open()
    FakeSocket.all[1]!.open()
    FakeSocket.all[1]!.drop(4403)
    expect(lost.events.status).toHaveBeenLastCalledWith('failed')
    expect(lost.waits).toHaveLength(0)
  })

  it('says failed at once where there is no WebSocket (a server)', () => {
    vi.stubGlobal('WebSocket', undefined)
    const events: SocketEvents = { status: vi.fn(), message: vi.fn() }
    const link = openSocket('ws://x/live', events)
    expect(events.status).toHaveBeenCalledWith('failed')
    expect(link.send('{}')).toBe(false)
  })
})
