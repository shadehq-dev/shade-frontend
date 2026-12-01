import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

  describe('when the browser gives up on the stream', () => {
    // Math.random() at 0.5 draws exactly the step: half to one and a half times it is the range.
    beforeEach(() => {
      vi.useFakeTimers()
      vi.stubGlobal('EventSource', FakeSource)
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
    })

    it('opens it again, waiting 500 ms and then twice as long up to 10 s, and asks again once it is back', () => {
      const changed = vi.fn()
      listenForChanges('/x', changed)
      FakeSource.all[0]!.dispatchEvent(new Event('open'))
      // A 502 as the container restarts: closed for good by the browser, so it is opened again.
      FakeSource.all[0]!.refused()
      vi.advanceTimersByTime(499)
      expect(FakeSource.all).toHaveLength(1)
      vi.advanceTimersByTime(1)
      expect(FakeSource.all).toHaveLength(2)
      FakeSource.all[1]!.refused()
      vi.advanceTimersByTime(1000)
      expect(FakeSource.all).toHaveLength(3)
      FakeSource.all[2]!.refused()
      vi.advanceTimersByTime(1999)
      expect(FakeSource.all).toHaveLength(3)
      vi.advanceTimersByTime(1)
      expect(FakeSource.all).toHaveLength(4)
      expect(changed).not.toHaveBeenCalled()
      // Back: the page asks again, and the wait starts over.
      FakeSource.all[3]!.dispatchEvent(new Event('open'))
      expect(changed).toHaveBeenCalledTimes(1)
      FakeSource.all[3]!.refused()
      vi.advanceTimersByTime(500)
      expect(FakeSource.all).toHaveLength(5)
      // Keeps doubling to the cap, and no further.
      for (let i = 0; i < 6; i++) {
        FakeSource.all.at(-1)!.refused()
        vi.advanceTimersByTime(10_000)
      }
      const count = FakeSource.all.length
      FakeSource.all.at(-1)!.refused()
      vi.advanceTimersByTime(9999)
      expect(FakeSource.all).toHaveLength(count)
      vi.advanceTimersByTime(1)
      expect(FakeSource.all).toHaveLength(count + 1)
    })

    it('spreads the wait over half to one and a half times the step', () => {
      listenForChanges('/x', vi.fn())
      vi.mocked(Math.random).mockReturnValue(0)
      FakeSource.all[0]!.refused()
      vi.advanceTimersByTime(249)
      expect(FakeSource.all).toHaveLength(1)
      vi.advanceTimersByTime(1)
      expect(FakeSource.all).toHaveLength(2)
      vi.mocked(Math.random).mockReturnValue(0.999)
      FakeSource.all[1]!.refused()
      vi.advanceTimersByTime(1498)
      expect(FakeSource.all).toHaveLength(2)
      vi.advanceTimersByTime(2)
      expect(FakeSource.all).toHaveLength(3)
    })

    it('gives up after 20 failures in a row, and counts again once it has opened', () => {
      listenForChanges('/x', vi.fn())
      // 19 retries follow the first failure; the 20th failure is the last.
      for (let i = 0; i < 25; i++) {
        FakeSource.all.at(-1)!.refused()
        vi.advanceTimersByTime(20_000)
      }
      expect(FakeSource.all).toHaveLength(20)
    })

    it('counts failures in a row only: an open starts the count over', () => {
      listenForChanges('/x', vi.fn())
      for (let i = 0; i < 15; i++) {
        FakeSource.all.at(-1)!.refused()
        vi.advanceTimersByTime(20_000)
      }
      FakeSource.all.at(-1)!.dispatchEvent(new Event('open'))
      for (let i = 0; i < 25; i++) {
        FakeSource.all.at(-1)!.refused()
        vi.advanceTimersByTime(20_000)
      }
      expect(FakeSource.all).toHaveLength(16 + 19)
    })

    it('asks again when the stream opens after a failure that came before it ever opened', () => {
      const changed = vi.fn()
      listenForChanges('/x', changed)
      FakeSource.all[0]!.refused()
      vi.advanceTimersByTime(500)
      FakeSource.all[1]!.dispatchEvent(new Event('open'))
      expect(changed).toHaveBeenCalledTimes(1)
    })

    it('leaves a stream the browser is retrying by itself alone, and stops for good when told to', () => {
      const stop = listenForChanges('/x', vi.fn())
      // Still connecting after a dropped stream: the browser's own retry.
      FakeSource.all[0]!.dispatchEvent(new Event('error'))
      vi.advanceTimersByTime(60_000)
      expect(FakeSource.all).toHaveLength(1)
      FakeSource.all[0]!.refused()
      stop()
      vi.advanceTimersByTime(60_000)
      expect(FakeSource.all).toHaveLength(1)
      expect(FakeSource.all[0]!.closed).toBe(true)
    })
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
