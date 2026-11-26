import type { ToClient, ToServer } from './protocol'

// A connection to the game server that comes back by itself (phones sleep, Wi-Fi drops).
// The server lives at /room on the same address as the app (npm run play; or the hosted site).

/** The address names the room, so that Cloudflare can pass the connection straight to it; without one, a new room. */
export function roomUrl(room?: string | null): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room${room ? `?room=${encodeURIComponent(room)}` : ''}`
}

/** A connection can die without a word (the phone changed network): asked this often, silence means it did. */
const PING_MS = 30_000

export type Status = 'connecting' | 'open' | 'closed'

export class RoomClient {
  private ws: WebSocket | null = null
  private wait = 500
  private stopped = false
  private timer: number | undefined
  private pings: number | undefined
  private heard = true // anything, since the last ping

  private url: () => string
  private onMessage: (msg: ToClient) => void
  private onStatus: (status: Status) => void
  private onOpen: () => void // (re)introduce yourself: host or join again

  constructor(url: () => string, onMessage: (msg: ToClient) => void, onStatus: (status: Status) => void, onOpen: () => void) {
    this.url = url
    this.onMessage = onMessage
    this.onStatus = onStatus
    this.onOpen = onOpen
    this.connect()
  }

  private connect(): void {
    if (this.stopped) return
    this.onStatus('connecting')
    let ws: WebSocket
    try {
      ws = new WebSocket(this.url())
    } catch {
      return this.retry()
    }
    this.ws = ws
    ws.onopen = () => {
      this.wait = 500
      this.onStatus('open')
      this.onOpen()
      this.heard = true
      this.pings = window.setInterval(() => {
        if (!this.heard) return this.reconnect()
        this.heard = false
        this.send({ t: 'ping' })
      }, PING_MS)
    }
    ws.onmessage = (e) => {
      this.heard = true
      try {
        this.onMessage(JSON.parse(String(e.data)) as ToClient)
      } catch {
        // a broken frame: ignored
      }
    }
    ws.onclose = () => {
      window.clearInterval(this.pings)
      this.onStatus('closed')
      this.retry()
    }
  }

  /** Leaves this connection and opens a new one (at the address as it is now). */
  reconnect(): void {
    this.drop()
    this.onStatus('closed')
    this.retry()
  }

  private drop(): void {
    window.clearInterval(this.pings)
    if (!this.ws) return
    this.ws.onopen = this.ws.onmessage = this.ws.onclose = null
    this.ws.close()
    this.ws = null
  }

  private retry(): void {
    if (this.stopped) return
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.connect(), this.wait)
    this.wait = Math.min(8000, this.wait * 2)
  }

  send(msg: ToServer): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(msg))
    return true
  }

  close(): void {
    this.stopped = true
    window.clearTimeout(this.timer)
    this.drop()
    this.onStatus('closed')
  }
}
