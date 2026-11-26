import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TreeNode } from '@shadestack/tree'
import { createIsland } from '../src/island.ts'
import { resolvePage } from '../src/resolve.ts'
import type { SocketEvents } from '../src/socket.ts'
import { bound, el, ex, lit, text, tree } from '../src/test-helpers.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('an island listening to a socket (decision 0014 point 15.6)', () => {
  const islandData = () => {
    const result = resolvePage({
      tree: tree({
        id: 'ci',
        type: 'island',
        render: 'client',
        state: { live: { type: 'socket', initial: lit(null) }, count: { type: 'number', initial: lit(0) } },
        children: [
          el('p', 'p', { }, [text('t', bound('state.live.status + \' \' + formatNumber(state.live.count) + \' \' + state.live.type'))], {
            events: [{ on: 'load', actions: [{ action: 'listenSocket', plugin: 'chat', path: '/rooms/:room', socket: 'live', params: { room: ex('\'a b\'') }, then: [{ action: 'setState', state: 'count', value: ex('state.count + 1') }] }] }]
          }),
          el('b', 'button', { type: 'button' }, [text('u', 'Refresh')], { events: [{ on: 'click', actions: [{ action: 'sendSocket', socket: 'live', type: 'refresh', data: { n: ex('state.count') } }] }] })
        ]
      } as TreeNode),
      locale: 'en'
    })
    expect(result.issues).toEqual([])
    return result.islands[0]!
  }

  it('starts closed in the server-rendered state, then follows the connection, runs `then` and sends', async () => {
    vi.stubGlobal('location', { href: 'http://localhost/' })
    const data = islandData()
    expect(data.state.live).toEqual({ status: 'closed', count: 0, type: '' })
    const links: { address: string, events: SocketEvents, send: ReturnType<typeof vi.fn>, close: ReturnType<typeof vi.fn> }[] = []
    const island = createIsland(data, {
      socket: (address, events) => {
        const link = { address, events, send: vi.fn(() => true), close: vi.fn() }
        links.push(link)
        return link
      }
    })
    await island.start()
    expect(links[0]!.address).toBe('ws://localhost/api/v1/account/chat/rooms/a%20b')
    expect(island.state().live).toEqual({ status: 'connecting', count: 0, type: '' })
    links[0]!.events.status('open')
    links[0]!.events.message('changed')
    expect(island.state()).toMatchObject({ live: { status: 'open', count: 1, type: 'changed' }, count: 1 })
    // Back after a drop: it looks again, without a message.
    links[0]!.events.status('connecting')
    links[0]!.events.status('open')
    expect(island.state().count).toBe(2)
    await island.dispatch(1, 'click', { value: '', checked: false })
    expect(links[0]!.send).toHaveBeenCalledWith('{"type":"refresh","data":{"n":2}}')
    // Starting again keeps the one connection; leaving the page ends it and later messages do nothing.
    await island.start()
    expect(links).toHaveLength(1)
    island.stop()
    expect(links[0]!.close).toHaveBeenCalledTimes(1)
    links[0]!.events.message('changed')
    expect(island.state().count).toBe(2)
  })
})
