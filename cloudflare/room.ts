import { Rooms, type Connection, type SavedRoom, type Who } from '../src/net/rooms'
import type { RoomContext, Socket } from './types'

// One game room on Cloudflare (a Durable Object, one per session code). The rules are src/net/rooms.ts,
// the same as on the Storyteller's laptop; this only keeps the room while it sleeps.
//
// Between messages Cloudflare may put the room to sleep (so a quiet evening costs nothing): the
// connections stay open, but everything in memory goes. So after each message the room is saved,
// and each connection carries a note of whose it is.

interface Note {
  code: string
  mayCreate: boolean
  who: Who | null
}

const HOUR = 3600_000
const IDLE = 12 * HOUR
const MAX_SOCKETS = 80 // (30 players, the Storyteller, and phones coming back before their old connection is gone)
const MAX_MESSAGES = 200 // from one connection in ten seconds: far more than a game sends

export class GameRoom {
  private ctx: RoomContext
  private rooms: Rooms | null = null
  private code = ''
  private conns = new Map<Socket, Connection>()
  private notes = new Map<Socket, string>()
  private counts = new Map<Socket, { since: number; n: number }>()
  private written = ''
  private alarmHour = 0

  constructor(ctx: RoomContext) {
    this.ctx = ctx
    // Answered without waking the room.
    ctx.setWebSocketAutoResponse(new (globalThis as unknown as { WebSocketRequestResponsePair: new (ask: string, answer: string) => unknown }).WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'))
    const saved = ctx.storage.kv.get<SavedRoom>('room')
    const here = ctx.getWebSockets().map((ws) => [ws, ws.deserializeAttachment() as Note] as const)
    const code = saved?.code ?? here[0]?.[1].code
    if (!code) return
    this.open(code)
    for (const [ws, note] of here) this.know(ws, note.mayCreate)
    if (saved) {
      this.rooms!.restore(saved, here.map(([ws, note]) => [this.conns.get(ws)!, note.who]))
      this.written = this.textOf(saved)
      this.alarmHour = Math.floor(saved.touched / HOUR)
    }
  }

  private open(code: string): Rooms {
    this.code = code
    return (this.rooms ??= new Rooms(undefined, undefined, code))
  }

  private know(ws: Socket, mayCreate: boolean): Connection {
    const conn: Connection = {
      mayCreate,
      send: (msg) => {
        try {
          ws.send(JSON.stringify(msg))
        } catch {
          // (It went away a moment ago; Cloudflare says so next.)
        }
      },
    }
    this.conns.set(ws, conn)
    return conn
  }

  /** A new connection, passed on by the Worker: ?room=CODE, and &new when the code was just made. */
  async fetch(request: Request): Promise<Response> {
    const asked = new URL(request.url).searchParams
    const code = asked.get('room') ?? ''
    const mayCreate = asked.has('new')
    const rooms = this.open(code)
    if (mayCreate && (rooms.saved(code) || this.conns.size)) return new Response('That code is taken.', { status: 409 })
    if (this.conns.size >= MAX_SOCKETS) return new Response('This game is full.', { status: 503 })
    const pair = new (globalThis as unknown as { WebSocketPair: new () => { 0: Socket; 1: Socket } }).WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    this.know(pair[1], mayCreate)
    this.note()
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit)
  }

  async webSocketMessage(ws: Socket, data: string | ArrayBuffer): Promise<void> {
    const conn = this.conns.get(ws)
    if (!conn || !this.rooms) return
    const now = Date.now()
    let count = this.counts.get(ws)
    if (!count || now - count.since > 10_000) this.counts.set(ws, (count = { since: now, n: 0 }))
    if (++count.n > MAX_MESSAGES) {
      ws.close(1008, 'Too many messages.')
      return this.gone(ws)
    }
    this.rooms.handleText(conn, typeof data === 'string' ? data : new TextDecoder().decode(data))
    await this.keep()
  }

  async webSocketClose(ws: Socket): Promise<void> {
    await this.gone(ws)
  }

  async webSocketError(ws: Socket): Promise<void> {
    await this.gone(ws)
  }

  /** Half a day after the room was last used (give or take an hour), it is deleted. */
  async alarm(): Promise<void> {
    const saved = this.rooms?.saved(this.code)
    if (saved && Date.now() - saved.touched < IDLE) return this.ctx.storage.setAlarm(saved.touched + IDLE)
    await this.forget()
    for (const ws of this.conns.keys()) ws.close(1000, 'This game is over.')
  }

  private async gone(ws: Socket): Promise<void> {
    const conn = this.conns.get(ws)
    if (!conn) return
    this.conns.delete(ws)
    this.notes.delete(ws)
    this.counts.delete(ws)
    this.rooms?.closed(conn)
    await this.keep()
  }

  /** Notes on each connection whose it is (only where that changed). */
  private note(): void {
    for (const [ws, conn] of this.conns) {
      const note: Note = { code: this.code, mayCreate: conn.mayCreate ?? false, who: this.rooms?.whoIs(conn) ?? null }
      const text = JSON.stringify(note)
      if (this.notes.get(ws) === text) continue
      ws.serializeAttachment(note)
      this.notes.set(ws, text)
    }
  }

  /** Saved only when something changed (once an hour, the time it was last used counts as a change). */
  private textOf = (room: SavedRoom) => JSON.stringify({ ...room, touched: Math.floor(room.touched / HOUR) })

  private async keep(): Promise<void> {
    this.note()
    const room = this.rooms?.saved(this.code)
    if (!room) {
      if (this.written) await this.forget()
      return
    }
    const text = this.textOf(room)
    if (text === this.written) return
    this.written = text
    this.ctx.storage.kv.put('room', room)
    const hour = Math.floor(room.touched / HOUR)
    if (hour !== this.alarmHour) {
      this.alarmHour = hour
      await this.ctx.storage.setAlarm(room.touched + IDLE)
    }
  }

  private async forget(): Promise<void> {
    this.written = ''
    this.alarmHour = 0
    this.rooms = null
    this.open(this.code)
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }
}
