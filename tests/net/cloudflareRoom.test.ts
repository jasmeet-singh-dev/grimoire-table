// A room on Cloudflare, with a stand-in for Cloudflare that can put it to sleep at any moment.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GameRoom } from '../../cloudflare/room'
import type { RoomContext, Socket } from '../../cloudflare/types'
import type { ToClient, ToServer } from '../../src/net/protocol'

type Msg<T> = Extract<ToClient, { t: T }>
class FakeSocket implements Socket {
  got: ToClient[] = []
  note: unknown = null
  closed = false
  send(text: string) { this.got.push(JSON.parse(text)) }
  close() { this.closed = true }
  serializeAttachment(v: unknown) { this.note = structuredClone(v) }
  deserializeAttachment() { return structuredClone(this.note) }
  last<T extends ToClient['t']>(t: T) { return this.got.findLast((m) => m.t === t) as Msg<T> }
}

const CODE = 'EMBER-52-K7QM'
let kv: Map<string, unknown>
let sockets: FakeSocket[]
let alarm: number | null
let writes: number
let room: GameRoom
let made: FakeSocket

const ctx: RoomContext = {
  storage: {
    kv: { get: <T,>(k: string) => structuredClone(kv.get(k)) as T | undefined, put: (k, v) => { writes++; kv.set(k, structuredClone(v)) } },
    setAlarm: async (at) => { alarm = at },
    deleteAlarm: async () => { alarm = null },
    deleteAll: async () => kv.clear(),
  },
  acceptWebSocket: (ws) => void sockets.push(ws as FakeSocket),
  getWebSockets: () => sockets.filter((s) => !s.closed),
  setWebSocketAutoResponse: () => {},
}
/** Everything in memory goes; storage and connections stay. */
const sleep = () => { room = new GameRoom(ctx) }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-17T20:00:00Z') })
  kv = new Map()
  sockets = []
  alarm = null
  writes = 0
  vi.stubGlobal('WebSocketRequestResponsePair', class {})
  vi.stubGlobal('WebSocketPair', class { 0 = null; 1 = (made = new FakeSocket()) })
  // (Node refuses to make a 101 answer; Cloudflare doesn't.)
  vi.stubGlobal('Response', class { status: number; constructor(_: unknown, init: { status: number }) { this.status = init.status } })
  sleep()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const enter = async (fresh = false) => {
  const { status } = await room.fetch(new Request(`https://g.example/room?room=${CODE}${fresh ? '&new' : ''}`))
  return { status, ws: made }
}
const say = (ws: FakeSocket, msg: ToServer) => room.webSocketMessage(ws, JSON.stringify(msg))
const open = async () => {
  const { ws: host } = await enter(true)
  await say(host, { t: 'host' })
  return host
}
const join = async (host: FakeSocket, name: string) => {
  const { ws } = await enter()
  await say(ws, { t: 'join', room: CODE, name })
  await say(host, { t: 'admit', playerId: ws.last('joined').playerId })
  return ws
}
const state = (of: Record<string, string>): ToServer => ({ t: 'state', public: { scriptName: 'S' } as never, private: Object.fromEntries(Object.entries(of).map(([id, name]) => [id, { seat: 1, character: { name, team: 'T', side: 'good' as const } }])) })

describe('a room on Cloudflare', () => {
  it('plays on after sleeping between every two messages, each player still seeing only their own character', async () => {
    const host = await open()
    expect(host.last('hosted').room).toBe(CODE)
    sleep()
    const ana = await join(host, 'Ana')
    sleep()
    const ben = await join(host, 'Ben')
    sleep()
    const [a, b] = [ana, ben].map((p) => p.last('joined').playerId)
    await say(host, state({ [a]: 'Seer', [b]: 'Wolf' }))
    expect(ana.last('view').me.character?.name).toBe('Seer')
    expect(JSON.stringify(ana.got)).not.toContain('Wolf')
    expect(JSON.stringify(ben.got)).not.toContain('Seer')
    sleep()
    await say(host, { t: 'reveal', playerId: a, reveal: { title: 'You are', characters: [] } })
    expect(ana.last('reveal').reveal.title).toBe('You are')
    expect(ben.last('reveal')).toBeUndefined()
    sleep()
    await say(ben, { t: 'admit', playerId: a })
    expect(ben.last('error').message).toMatch(/Only the Storyteller/)
  })

  it('someone coming back after it slept gets their seat and their view, with the Storyteller away', async () => {
    const host = await open()
    const ana = await join(host, 'Ana')
    const { playerId, playerKey } = ana.last('joined')
    await say(host, state({ [playerId]: 'Seer' }))
    host.close()
    await room.webSocketClose(host)
    sleep()
    const { ws: again } = await enter()
    await say(again, { t: 'join', room: CODE, name: 'Ana', playerKey })
    expect(again.last('view').me.character?.name).toBe('Seer')
    // The old connection goes away only now, after another sleep: the new one keeps the seat.
    sleep()
    ana.close()
    await room.webSocketClose(ana)
    const { ws: back } = await enter()
    await say(back, { t: 'host', room: CODE, hostKey: host.last('hosted').hostKey })
    expect(back.last('players').players).toEqual([{ id: playerId, name: 'Ana', connected: true, admitted: true }])
  })

  it('someone waiting, or put out, stays so after a sleep', async () => {
    const host = await open()
    const ana = await join(host, 'Ana')
    const { ws: eve } = await enter()
    await say(eve, { t: 'join', room: CODE, name: 'Eve' })
    await say(host, { t: 'remove', playerId: ana.last('joined').playerId })
    sleep()
    const seen = [ana.got.length, eve.got.length]
    await say(host, state({ [ana.last('joined').playerId]: 'Seer', [eve.last('joined').playerId]: 'Wolf' }))
    expect([ana.got.length, eve.got.length]).toEqual(seen)
  })

  it('a wrong code finds nothing, makes nothing, and cannot be used to open a room', async () => {
    const { ws } = await enter()
    await say(ws, { t: 'join', room: CODE, name: 'Eve' })
    expect(ws.last('error').message).toMatch(/No game with that code/)
    sleep()
    await say(ws, { t: 'host' })
    expect(ws.last('error').message).toMatch(/No game with that code/)
    expect(kv.size).toBe(0)
  })

  it('a code in use is not given to a second game, and a stranger cannot take the room', async () => {
    const host = await open()
    expect((await enter(true)).status).toBe(409)
    const { ws } = await enter()
    for (const hostKey of [undefined, 'guess']) await say(ws, { t: 'host', room: CODE, hostKey })
    expect(ws.got.map((m) => m.t)).toEqual(['error', 'error'])
    await say(ws, { t: 'host' })
    expect(ws.last('hosted')).toBeUndefined()
    expect(host.closed).toBe(false)
  })

  it('"Stop hosting" deletes everything at once', async () => {
    const host = await open()
    const ana = await join(host, 'Ana')
    expect(kv.size).toBe(1)
    await say(ana, { t: 'end' })
    expect(kv.size).toBe(1) // (only the Storyteller can)
    await say(host, { t: 'end' })
    expect(ana.last('removed')).toEqual({ t: 'removed', why: 'ended' })
    expect([kv.size, alarm]).toEqual([0, null])
  })

  it('a forgotten room is deleted after half a day, but not while it is used', async () => {
    const host = await open()
    expect(alarm).toBe(Date.now() + 12 * 3600_000)
    vi.advanceTimersByTime(11 * 3600_000)
    await say(host, state({}))
    vi.advanceTimersByTime(2 * 3600_000)
    sleep()
    await room.alarm()
    expect(kv.size).toBe(1)
    vi.advanceTimersByTime(12 * 3600_000)
    await room.alarm()
    expect(kv.size).toBe(0)
    expect(host.closed).toBe(true)
  })

  it('saves only changes, and cuts off a connection that floods it', async () => {
    const host = await open()
    await say(host, state({}))
    const before = writes
    for (let i = 0; i < 50; i++) await say(host, state({}))
    expect(writes).toBe(before)
    for (let i = 0; i < 200; i++) await say(host, state({}))
    expect(host.closed).toBe(true)
  })
})
