import { openSocket, socketAddress, type SocketEvents, type SocketLink, type SocketStatus } from '@shadestack/client/live'

export { socketAddress, type SocketEvents, type SocketLink }

/*
 * The islands' sockets in the browser (decision 0011 point 21.6): what an island holds of a plugin's socket
 * (`@shadestack/client/live` opens it, with the visitor's cookies, by `listenSocket`). A chunk of its own, loaded only on
 * a page whose islands listen to a socket (`island.ts`, `loadSocket`).
 */

/** What an island holds of a socket it listens to. */
export interface Listening {
  send: (type: string, data: object) => boolean
  close: () => void
}

/** The most a message sent on a socket may be: the server's limit (decision 0011 point 21.3). */
const MESSAGE_BYTES = 64 * 1024

/**
 * What an island's `listenSocket` keeps in its socket state, and what it does as the connection goes: `heard` gets the
 * state (`{ status, count, type }`), `then` runs after each message and when the connection is back after a drop (something
 * may have changed meanwhile). `open` is the default `openSocket` unless the island was given another.
 */

export function listenSocket(
  address: string,
  open: ((address: string, events: SocketEvents) => SocketLink) | undefined,
  island: { heard: (heard: { status: SocketStatus, count: number, type: string }) => void, then: () => void }
): Listening {
  let heard = { status: 'connecting' as SocketStatus, count: 0, type: '' }
  let wasOpen = false
  const tell = (changes: Partial<typeof heard>) => {
    heard = { ...heard, ...changes }
    island.heard(heard)
  }
  tell({})
  const link = (open ?? openSocket)(address, {
    status: (status) => {
      tell({ status })
      if (status === 'open' && wasOpen) island.then()
      if (status === 'open') wasOpen = true
    },
    message: (type) => {
      tell({ count: heard.count + 1, type })
      island.then()
    }
  })
  return {
    send: (type, data) => {
      const text = JSON.stringify(Object.keys(data).length ? { type, data } : { type })
      return text.length <= MESSAGE_BYTES && link.send(text)
    },
    close: () => link.close()
  }
}
