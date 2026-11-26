import { MAX_MESSAGE_BYTES, type PlayerSummary, type PrivateView, type ToClient, type ToServer } from './protocol'
import { newCode, readCode } from './code'
import type { PublicState } from '../game/publicState'

// The room server's logic, apart from any network: the Storyteller's laptop (server/room-server.ts, all
// rooms in one) and Cloudflare (cloudflare/room.ts, one room each) feed it messages and deliver what it sends.
//
// A room has one host (the Storyteller) and players. Keys (random, kept on each device) let
// a host or player come back after a reload or a dropped connection.
//
// Knowing the code isn't enough to see anything: a newcomer waits until the host lets them in.

export interface Connection {
  send: (msg: ToClient) => void
  /** Where it comes from, so that wrong codes are counted per device, not per connection. */
  address?: string
  /** False if this connection may only enter a room that exists. */
  mayCreate?: boolean
}

interface Player {
  id: string
  key: string
  name: string
  conn: Connection | null
  admitted: boolean
}

interface Room {
  code: string
  hostKey: string
  host: Connection | null
  players: Map<string, Player>
  public: PublicState | null
  private: Record<string, PrivateView>
  touched: number
  locked: boolean // no new players
}

/** Whose a connection is. */
export type Who = { room: string; role: 'host' } | { room: string; role: 'player'; id: string }

/** A room without its connections, to keep while the server sleeps. */
export type SavedRoom = Omit<Room, 'host' | 'players'> & { players: Omit<Player, 'conn'>[] }

const IDLE_MS = 12 * 3600_000
const MAX_PLAYERS = 30
const MAX_ROOMS = 500
/** Wrong codes allowed from one address in a minute; after that even a right one is refused. */
const MAX_WRONG = 10
const WRONG_MS = 60_000
const TOO_MANY = 'Too many wrong codes. Wait a minute, then try again.'
/** Keys must not be guessable from other keys, so not Math.random. */
export const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
const NO_VIEW: PrivateView = { seat: null, character: null }

export class Rooms {
  private rooms = new Map<string, Room>()
  private who = new Map<Connection, Who>()

  private wrong = new Map<string | Connection, number[]>() // when each address got a code wrong

  private random: () => number
  private now: () => number
  private only?: string

  /** `only`: this server is for one room, with this code. */
  constructor(random: () => number = secureRandom, now: () => number = Date.now, only?: string) {
    this.random = random
    this.now = now
    this.only = only
  }

  saved(code: string): SavedRoom | null {
    const room = this.rooms.get(code)
    if (!room) return null
    return {
      code: room.code, hostKey: room.hostKey, public: room.public, private: room.private, touched: room.touched, locked: room.locked,
      players: [...room.players.values()].map(({ id, key, name, admitted }) => ({ id, key, name, admitted })),
    }
  }

  /** Puts a saved room back, with the connections that are still open and whose they are. */
  restore(saved: SavedRoom, here: (readonly [Connection, Who | null])[]): void {
    const room: Room = { ...saved, host: null, players: new Map(saved.players.map((p) => [p.id, { ...p, conn: null }])) }
    this.rooms.set(room.code, room)
    for (const [conn, who] of here) {
      const player = who?.role === 'player' ? room.players.get(who.id) : undefined
      if (!who || (who.role === 'player' && !player)) continue
      this.who.set(conn, who)
      if (player) player.conn = conn
      else room.host = conn
    }
    for (const p of room.players.values()) if (!p.admitted && !p.conn) room.players.delete(p.id)
  }

  /** Whose a connection is; null once a newer one has taken its place. */
  whoIs(conn: Connection): Who | null {
    const who = this.who.get(conn)
    const room = who && this.rooms.get(who.room)
    if (!room) return null
    return (who.role === 'host' ? room.host : room.players.get(who.id)?.conn) === conn ? who : null
  }

  private token(): string {
    return Array.from({ length: 24 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(this.random() * 32)]).join('')
  }

  private freeCode(): string {
    if (this.only) return this.only
    for (;;) {
      const code = newCode(this.random)
      if (!this.rooms.has(code)) return code
    }
  }

  private recentWrong(conn: Connection): number[] {
    return (this.wrong.get(conn.address ?? conn) ?? []).filter((at) => this.now() - at < WRONG_MS)
  }

  private blocked(conn: Connection): boolean {
    return this.recentWrong(conn).length >= MAX_WRONG
  }

  private countWrong(conn: Connection): void {
    this.wrong.set(conn.address ?? conn, [...this.recentWrong(conn), this.now()])
  }

  /** Handles one message (already parsed) from a connection. */
  handle(conn: Connection, raw: unknown): void {
    const msg = raw as ToServer
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return conn.send({ t: 'error', message: 'Not a message.' })
    switch (msg.t) {
      case 'ping':
        return conn.send({ t: 'pong' })
      case 'host':
        return this.host(conn, msg)
      case 'join':
        return this.join(conn, msg)
      case 'state':
        return this.state(conn, msg)
      case 'reveal':
        return this.reveal(conn, msg)
      case 'admit':
        return this.admit(conn, msg)
      case 'remove':
        return this.remove(conn, msg)
      case 'lock':
        return this.lock(conn, msg)
      case 'end':
        return this.end(conn)
      default:
        return conn.send({ t: 'error', message: 'Unknown message.' })
    }
  }

  /** Parses a text frame, refusing anything too big or not JSON. */
  handleText(conn: Connection, text: string): void {
    if (text.length > MAX_MESSAGE_BYTES) return conn.send({ t: 'error', message: 'Message too big.' })
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return conn.send({ t: 'error', message: 'Not JSON.' })
    }
    try {
      this.handle(conn, data)
    } catch {
      // Fields of the wrong kind: refuse that message; the other games go on.
      conn.send({ t: 'error', message: 'Not a message.' })
    }
  }

  /** A connection went away: the seat stays, marked not connected (someone still waiting is forgotten). */
  closed(conn: Connection): void {
    const me = this.who.get(conn)
    this.who.delete(conn)
    const room = me && this.rooms.get(me.room)
    if (!room) return
    if (me.role === 'host' && room.host === conn) room.host = null
    if (me.role === 'player') {
      const p = room.players.get(me.id)
      if (p?.conn === conn) {
        p.conn = null
        if (!p.admitted) room.players.delete(p.id)
      }
      this.tellHost(room)
    }
  }

  /** Forgets rooms nobody has used for half a day, and old wrong codes. */
  sweep(): void {
    for (const [code, room] of this.rooms) if (this.now() - room.touched > IDLE_MS) this.rooms.delete(code)
    for (const [from, at] of this.wrong) if (at.every((t) => this.now() - t >= WRONG_MS)) this.wrong.delete(from)
  }

  private host(conn: Connection, msg: Extract<ToServer, { t: 'host' }>): void {
    let room = msg.room ? this.rooms.get(readCode(String(msg.room))) : undefined
    if (msg.room && (!room || room.hostKey !== msg.hostKey)) {
      // (Counted too, or this would be a way to find out which codes are in use.)
      if (this.blocked(conn)) return conn.send({ t: 'error', message: TOO_MANY })
      this.countWrong(conn)
      if (room) return conn.send({ t: 'error', message: 'That room belongs to another Storyteller.' })
    }
    // A connection hosts one room: asking again gives the same one.
    const mine = this.who.get(conn)
    if (!room && mine?.role === 'host') room = this.rooms.get(mine.room)
    if (!room) {
      if (conn.mayCreate === false) return conn.send({ t: 'error', message: 'No game with that code any more.' })
      if (this.rooms.size >= (this.only ? 1 : MAX_ROOMS)) return conn.send({ t: 'error', message: 'This server has too many games. Try again later.' })
      room = { code: this.freeCode(), hostKey: this.token(), host: null, players: new Map(), public: null, private: {}, touched: this.now(), locked: false }
      this.rooms.set(room.code, room)
    }
    room.host = conn
    room.touched = this.now()
    this.who.set(conn, { room: room.code, role: 'host' })
    conn.send({ t: 'hosted', room: room.code, hostKey: room.hostKey })
    this.tellHost(room)
  }

  private join(conn: Connection, msg: Extract<ToServer, { t: 'join' }>): void {
    const room = this.rooms.get(readCode(String(msg.room ?? '')))
    const name = String(msg.name ?? '').trim().slice(0, 30)
    const here = this.who.get(conn)
    // Coming back with their key, or asking twice on one connection: the same player.
    let player = room && [...room.players.values()].find((p) => p.key === msg.playerKey || (here?.role === 'player' && here.room === room.code && here.id === p.id))
    if (!player && this.blocked(conn)) return conn.send({ t: 'error', message: TOO_MANY })
    if (!room) {
      this.countWrong(conn)
      return conn.send({ t: 'error', message: 'No game with that code. Check it with your Storyteller.' })
    }
    if (!player) {
      if (room.locked) return conn.send({ t: 'error', message: 'The Storyteller has closed this game to new players.' })
      if (!name) return conn.send({ t: 'error', message: 'Enter your name.' })
      if (room.players.size >= MAX_PLAYERS) return conn.send({ t: 'error', message: 'This game is full.' })
      player = { id: this.token().slice(0, 10), key: this.token(), name, conn: null, admitted: false }
      room.players.set(player.id, player)
    } else if (name) player.name = name
    if (player.conn && player.conn !== conn) {
      // One seat, one screen: the old one must not go on looking as if it were in the game.
      this.who.delete(player.conn)
      player.conn.send({ t: 'replaced' })
    }
    player.conn = conn
    room.touched = this.now()
    this.who.set(conn, { room: room.code, role: 'player', id: player.id })
    conn.send({ t: 'joined', room: room.code, playerId: player.id, playerKey: player.key, admitted: player.admitted })
    if (player.admitted) this.sendView(room, player)
    this.tellHost(room)
  }

  private sendView(room: Room, p: Player): void {
    p.conn?.send({ t: 'view', public: room.public, me: room.private[p.id] ?? NO_VIEW })
  }

  private admit(conn: Connection, msg: Extract<ToServer, { t: 'admit' }>): void {
    const room = this.hostRoom(conn)
    const player = room?.players.get(String(msg.playerId))
    if (!room || !player || player.admitted) return
    player.admitted = true
    if (player.conn) player.conn.send({ t: 'joined', room: room.code, playerId: player.id, playerKey: player.key, admitted: true })
    this.sendView(room, player)
    this.tellHost(room)
  }

  private remove(conn: Connection, msg: Extract<ToServer, { t: 'remove' }>): void {
    const room = this.hostRoom(conn)
    const player = room?.players.get(String(msg.playerId))
    if (!room || !player) return
    room.players.delete(player.id)
    delete room.private[player.id]
    if (player.conn) {
      this.countWrong(player.conn) // (so someone refused can't keep asking)
      this.who.delete(player.conn)
      player.conn.send({ t: 'removed', why: player.admitted ? 'put out' : 'refused' })
    }
    this.tellHost(room)
  }

  private lock(conn: Connection, msg: Extract<ToServer, { t: 'lock' }>): void {
    const room = this.hostRoom(conn)
    if (!room) return
    room.locked = msg.on === true
    this.tellHost(room)
  }

  /** The Storyteller has stopped hosting: nothing of the room is kept. */
  private end(conn: Connection): void {
    const room = this.hostRoom(conn)
    if (!room) return
    this.rooms.delete(room.code)
    this.who.delete(conn)
    for (const p of room.players.values()) {
      if (!p.conn) continue
      this.who.delete(p.conn)
      p.conn.send({ t: 'removed', why: 'ended' })
    }
  }

  private hostRoom(conn: Connection): Room | null {
    const me = this.who.get(conn)
    if (!me || me.role !== 'host') {
      conn.send({ t: 'error', message: 'Only the Storyteller can do that.' })
      return null
    }
    return this.rooms.get(me.room) ?? null
  }

  private state(conn: Connection, msg: Extract<ToServer, { t: 'state' }>): void {
    const room = this.hostRoom(conn)
    if (!room) return
    room.public = msg.public ?? null
    room.private = msg.private && typeof msg.private === 'object' ? msg.private : {}
    room.touched = this.now()
    // Each player let in gets the public view and their OWN private view, nothing else.
    for (const p of room.players.values()) if (p.admitted) this.sendView(room, p)
  }

  private reveal(conn: Connection, msg: Extract<ToServer, { t: 'reveal' }>): void {
    const room = this.hostRoom(conn)
    if (!room) return
    const player = room.players.get(String(msg.playerId))
    if (!player?.conn || !player.admitted) return conn.send({ t: 'error', message: 'That player is not connected.' })
    player.conn.send({ t: 'reveal', reveal: msg.reveal })
  }

  private tellHost(room: Room): void {
    const players: PlayerSummary[] = [...room.players.values()].map((p) => ({ id: p.id, name: p.name, connected: !!p.conn, admitted: p.admitted }))
    room.host?.send({ t: 'players', players, locked: room.locked })
  }
}
