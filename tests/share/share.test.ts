// "Share this game": nothing anyone typed leaves the device, and the receiving end is strict.
import { beforeEach, describe, expect, it } from 'vitest'
import { localDb } from '../../server/share-db'
import { handleGames } from '../../src/share/service'
import { readSharedGame, toSharedGame } from '../../src/share/sharedGame'
import type { HistoryGame } from '../../src/store/history'

const SECRET = 'Zelda'
/** A game in which every field someone could have typed (or that comes from names) holds a name. */
const game = (over: Partial<HistoryGame> = {}): HistoryGame => ({
  id: `custom-${SECRET}-5`, date: '2026-12-17T20:31:05.123Z', scriptId: `import-${SECRET}`, scriptName: `${SECRET}'s birthday`, winner: 'good', days: 3,
  seats: [
    { name: SECRET, roleId: 'seer', roleName: SECRET, teamId: 'villagers', side: 'good', dead: true, died: { kind: 'night', number: 2, cause: `Killed by ${SECRET}` } },
    { name: SECRET, roleId: SECRET.toLowerCase(), roleName: SECRET, teamId: `team-${SECRET}`, side: 'good', dead: false },
    { name: SECRET, roleId: 'werewolf', roleName: 'Werewolf', teamId: 'werewolves', side: 'evil', dead: true, died: { kind: 'day', number: 3, cause: 'Lynched' } },
  ],
  executions: [{ day: 1, seat: null }, { day: 3, seat: 2 }], rating: 4, felt: 'fair', ...over,
})

describe('what leaves the device', () => {
  it('holds no name, typed text, id or exact date', () => {
    const shared = toSharedGame(game())!
    expect(JSON.stringify(shared)).not.toMatch(/zelda/i)
    expect(shared).toEqual({
      month: '2026-12', scriptId: 'custom', winner: 'good', days: 3,
      seats: [
        { roleId: 'seer', teamId: 'villagers', side: 'good', dead: true, died: { kind: 'night', number: 2 } },
        { roleId: 'custom', teamId: 'custom', side: 'good', dead: false },
        { roleId: 'werewolf', teamId: 'werewolves', side: 'evil', dead: true, died: { kind: 'day', number: 3 } },
      ],
      executions: [{ day: 1, seat: null }, { day: 3, seat: 2 }], rating: 4, felt: 'fair',
    })
  })

  it('names a built-in script', () => expect(toSharedGame(game({ scriptId: 'werewolf' }))!.scriptId).toBe('werewolf'))

  it('drops anything extra a stranger adds, and refuses what is not a game', () => {
    const good = toSharedGame(game())!
    expect(readSharedGame({ ...good, note: SECRET, seats: good.seats.map((s) => ({ ...s, name: SECRET })) })).toEqual(good)
    for (const bad of [null, [], 'x', {}, { ...good, month: '2026-12-17' }, { ...good, winner: SECRET }, { ...good, days: 1e9 }, { ...good, seats: [] }, { ...good, seats: Array(31).fill(good.seats[0]) }, { ...good, seats: [SECRET] }]) {
      expect(readSharedGame(bad)).toBeNull()
    }
  })
})

describe('the receiving end', () => {
  let db: ReturnType<typeof localDb>
  let visitor = 0
  beforeEach(() => {
    db = localDb(':memory:')
    visitor++ // (the hourly limit is per visitor, and remembered between tests)
  })
  const at = 'https://grimoire.example/api/games'
  const ask = async (method: string, body?: unknown, { origin, ...options }: { origin?: string; alsoFrom?: string; now?: Date; visitor?: string } = {}) => {
    const r = await handleGames(new Request(at, {
      method, headers: { 'content-type': 'application/json', ...(origin && { origin }) }, ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }), db, { visitor: `v${visitor}`, ...options })
    return { status: r.status, headers: r.headers, body: r.status === 204 ? null : await r.json() }
  }
  const stored = () => db.prepare('SELECT COUNT(*) AS n, MIN(game) AS game, MIN(received) AS received FROM games WHERE id <> ?').bind('').first<{ n: number; game: string; received: string }>()
  const shared = toSharedGame(game())!

  it('keeps a game, with nothing about who sent it, and gives back a key that deletes it', async () => {
    const { status, body } = await ask('POST', { ...shared, name: SECRET }, { now: new Date('2026-12-17T20:31:05Z') })
    expect(status).toBe(201)
    const row = (await stored())!
    expect(JSON.parse(row.game)).toEqual(shared)
    expect(row.received).toBe('2026-12')
    const all = JSON.stringify(await db.prepare('SELECT * FROM games WHERE id = ?').bind(body.id).first())
    expect(all).not.toContain(body.key) // (only its hash, so even a leaked database can't delete games)
    expect(all).not.toContain(`v${visitor}`)
    await ask('DELETE', { id: body.id, key: 'f'.repeat(32) })
    expect((await stored())!.n).toBe(1)
    await ask('DELETE', { id: body.id, key: body.key })
    expect((await stored())!.n).toBe(0)
  })

  it('lets nobody read games', async () => {
    const { body } = await ask('POST', shared)
    expect((await ask('GET')).body).toEqual({ sharing: true })
    for (const method of ['PUT', 'PATCH']) expect((await ask(method, { id: body.id })).status).toBe(405)
  })

  it('refuses what is not a game, or is too big', async () => {
    for (const bad of ['{', 'null', '[]', '{}', JSON.stringify(shared).padEnd(20_000), { ...shared, seats: "'); DROP TABLE games;--" }]) expect((await ask('POST', bad)).status).toBe(400)
    expect((await ask('DELETE', { id: { a: 1 }, key: [] })).status).toBe(400)
    expect((await stored())!.n).toBe(0)
  })

  it('refuses other websites, except the one it is told about', async () => {
    const elsewhere = { origin: 'https://evil.example', alsoFrom: 'https://me.github.io' }
    expect((await ask('POST', shared, elsewhere)).status).toBe(403)
    expect((await ask('OPTIONS', undefined, elsewhere)).headers.get('access-control-allow-origin')).toBeNull()
    const mine = { origin: 'https://me.github.io', alsoFrom: 'https://me.github.io' }
    expect((await ask('OPTIONS', undefined, mine)).headers.get('access-control-allow-origin')).toBe('https://me.github.io')
    expect((await ask('POST', shared, mine)).status).toBe(201)
    expect((await ask('POST', shared, { origin: 'https://grimoire.example' })).status).toBe(201)
  })

  it('stops a flood from one visitor, and from everyone together', async () => {
    const codes = []
    for (let i = 0; i < 25; i++) codes.push((await ask('POST', shared)).status)
    expect(codes.filter((c) => c === 201)).toHaveLength(20)
    expect((await ask('POST', shared, { visitor: 'someone else' })).status).toBe(201)
    const now = new Date('2030-06-01T10:00:00Z')
    await db.prepare('INSERT INTO days (day, games) VALUES (?, ?)').bind('2030-06-01', 2000).run()
    expect((await ask('POST', shared, { visitor: 'a third', now })).status).toBe(429)
  })

  it('forgets games after two years', async () => {
    await ask('POST', shared, { now: new Date('2026-12-17T00:00:00Z') })
    await ask('POST', shared, { now: new Date('2028-12-30T00:00:00Z') })
    expect((await stored())!.n).toBe(2)
    await ask('POST', shared, { now: new Date('2029-01-01T00:00:00Z') })
    expect((await stored())!.n).toBe(2) // the first is gone
  })

  it('says so plainly when the database fails', async () => {
    db.close()
    expect(await ask('POST', shared)).toMatchObject({ status: 503, body: { error: expect.stringContaining('not working right now') } })
  })
})
