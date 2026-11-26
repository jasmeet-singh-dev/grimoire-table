// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Rooms, type Connection } from '../../src/net/rooms'
import type { ToClient } from '../../src/net/protocol'
import { useHostStore } from '../../src/net/hostStore'
import { useGameStore } from '../../src/store/gameStore'

// The Storyteller's real host store, talking to the real room rules.
let rooms: Rooms
class Socket {
  static OPEN = 1
  readyState = 1
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  conn: Connection = { send: (m) => this.onmessage?.({ data: JSON.stringify(m) }) }
  constructor() { queueMicrotask(() => this.onopen?.()) }
  send(text: string) { rooms.handleText(this.conn, text) }
  close() { rooms.closed(this.conn) }
}
const game = () => useGameStore.getState()
const host = () => useHostStore.getState()
const names = () => game().players.slice(0, 5).map((p) => p.name)
const flush = () => vi.advanceTimersByTimeAsync(400)

const join = async (name: string, letIn = true) => {
  const got: ToClient[] = []
  const conn: Connection = { send: (m) => got.push(m) }
  rooms.handle(conn, { t: 'join', room: host().room!, name })
  const me = got[0] as Extract<ToClient, { t: 'joined' }>
  if (letIn) host().admit(me.playerId)
  await flush()
  return { id: me.playerId, got, view: () => got.findLast((m) => m.t === 'view') as Extract<ToClient, { t: 'view' }> }
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', Socket)
  localStorage.clear()
  rooms = new Rooms()
  game().resetGame()
  game().setPlayerCount(5)
  host().start()
  await flush()
})
afterEach(() => {
  host().stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sitting down', () => {
  it('whoever is let in takes a seat, with their name on it, on both screens', async () => {
    const people = []
    for (const n of ['Ana', 'Ben', 'Cleo', 'Dan', 'Eve']) people.push(await join(n))
    expect(names()).toEqual(['Ana', 'Ben', 'Cleo', 'Dan', 'Eve'])
    for (const [i, p] of people.entries()) {
      expect(p.view().me.seat).toBe(i + 1)
      expect(p.view().public!.seats.map((s) => s.name)).toEqual(names())
    }
  })

  it('a seat already carrying their name is theirs; nobody sits before being let in', async () => {
    game().setPlayerName(game().players[3].id, 'ana')
    await join('Eve', false)
    expect(names()).toEqual(['', '', '', 'ana', ''])
    const ana = await join('Ana')
    expect(ana.view().me.seat).toBe(4)
    expect(names()).toEqual(['', '', '', 'ana', ''])
  })

  it('moving someone takes their name along; whoever sat there gets another seat', async () => {
    const ana = await join('Ana')
    const ben = await join('Ben')
    host().seat(ana.id, game().players[1].id)
    await flush()
    expect(names()).toEqual(['Ben', 'Ana', '', '', ''])
    expect([ana.view().me.seat, ben.view().me.seat]).toEqual([2, 1])
  })

  it('"Not seated" stays so, and a name the Storyteller typed is kept', async () => {
    const ana = await join('Ana')
    host().seat(ana.id, null)
    await join('Ben')
    expect(host().seats[ana.id]).toBe('')
    expect(names()).toEqual(['Ben', '', '', '', ''])
    game().setPlayerName(game().players[2].id, 'Annie')
    host().seat(ana.id, game().players[2].id)
    expect(names()[2]).toBe('Annie')
  })

  it('putting someone out frees the seat before the game, but not the name once it runs', async () => {
    const ana = await join('Ana')
    const ben = await join('Ben')
    host().remove(ana.id)
    await flush()
    expect(names()).toEqual(['', 'Ben', '', '', ''])
    await join('Cleo')
    expect(names()[0]).toBe('Cleo')
    useGameStore.setState({ phase: { kind: 'night', number: 1 } })
    host().remove(ben.id)
    await flush()
    expect(names()[1]).toBe('Ben')
  })

  it('a new game keeps everyone in their place', async () => {
    const people = [await join('Ana'), await join('Ben')]
    host().seat(people[1].id, game().players[3].id)
    await flush()
    game().resetGame()
    await flush()
    expect(names()).toEqual(['Ana', '', '', 'Ben', ''])
    expect(people.map((p) => p.view().me.seat)).toEqual([1, 4])
  })

  it('with more people than seats the last one stands, until there is a seat', async () => {
    for (const n of ['A', 'B', 'C', 'D', 'E']) await join(n)
    const fay = await join('Fay')
    expect(fay.view().me.seat).toBeNull()
    game().setPlayerCount(6)
    await flush()
    expect(fay.view().me.seat).toBe(6)
  })
})
