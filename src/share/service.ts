import { readSharedGame } from './sharedGame'

// The receiving end of "Share this game": /api/games. Cloudflare runs it from cloudflare/worker.ts;
// `npm run play:share` runs the same code on your own computer, to try it.
//
//   GET     is sharing on here?
//   POST    a game → { id, key }: the key is what takes it back
//   DELETE  { id, key } → the game is gone
//
// Nobody can read games through it, not even the sender: the site's owner gets them from the
// database. A visitor's address is only used in memory, to stop floods, and never stored.

/** The part of Cloudflare's D1 this uses. */
export interface Db {
  prepare(sql: string): { bind(...values: (string | number)[]): { run(): Promise<unknown>; first<T>(): Promise<T | null> } }
}

export const MAX_GAME_BYTES = 10_000
const KEEP_MONTHS = 24
const PER_DAY = 2000 // from everyone together
const PER_VISITOR = 20 // an hour
const HOUR = 3600_000

const recent = new Map<string, number[]>()
function tooMany(visitor: string, now: number): boolean {
  if (recent.size > 5000) recent.clear()
  const times = (recent.get(visitor) ?? []).filter((t) => now - t < HOUR)
  if (times.length >= PER_VISITOR) return true
  recent.set(visitor, [...times, now])
  return false
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
const secret = () => hex(crypto.getRandomValues(new Uint8Array(16)))
const hashOf = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))

/** The body as JSON, or undefined if it is too big or not JSON. */
async function bodyOf(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_GAME_BYTES) return undefined
  const text = await request.text()
  if (text.length > MAX_GAME_BYTES) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export async function handleGames(request: Request, db: Db, options: { visitor?: string; alsoFrom?: string; now?: Date } = {}): Promise<Response> {
  try {
    return await answerGames(request, db, options)
  } catch {
    // (The database is full for today, or not set up: say no more than that.)
    return new Response('{"error":"Sharing is not working right now. Try again later."}', { status: 503, headers: { 'Content-Type': 'application/json' } })
  }
}

/** `alsoFrom`: another site allowed to send games here (when the app lives elsewhere, such as GitHub Pages). */
async function answerGames(request: Request, db: Db, { visitor = '', alsoFrom = '', now = new Date() }: { visitor?: string; alsoFrom?: string; now?: Date }): Promise<Response> {
  const origin = request.headers.get('origin')
  const same = !origin || origin === new URL(request.url).origin
  const allowed = same || (alsoFrom !== '' && origin === alsoFrom)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
    ...(!same && allowed && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' }),
  }
  const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers })

  if (!allowed) return answer(403, { error: 'Games can only be shared from the grimoire itself.' })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method === 'GET') return answer(200, { sharing: true })
  if (request.method !== 'POST' && request.method !== 'DELETE') return answer(405, { error: 'Not something this does.' })
  // (A page elsewhere can only send JSON after asking first, and it is refused above.)
  if (!/^application\/json\b/.test(request.headers.get('content-type') ?? '')) return answer(415, { error: 'Send JSON.' })

  const body = await bodyOf(request)
  if (request.method === 'DELETE') {
    const { id, key } = (body ?? {}) as { id?: unknown; key?: unknown }
    if (typeof id !== 'string' || typeof key !== 'string') return answer(400, { error: 'Not a delete code.' })
    // (The same answer either way: it does not tell whether a game was there.)
    await db.prepare('DELETE FROM games WHERE id = ? AND key_hash = ?').bind(id, await hashOf(key)).run()
    return answer(200, { ok: true })
  }

  const game = readSharedGame(body)
  if (!game) return answer(400, { error: 'Not a finished game.' })
  if (tooMany(visitor, now.getTime())) return answer(429, { error: 'That is a lot of games at once. Try again in an hour.' })
  const today = now.toISOString().slice(0, 10)
  const day = await db.prepare('INSERT INTO days (day, games) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET games = games + 1 RETURNING games').bind(today).first<{ games: number }>()
  if ((day?.games ?? 0) > PER_DAY) return answer(429, { error: 'Enough games for today. Try again tomorrow.' })
  const oldest = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - KEEP_MONTHS, 1)).toISOString()
  await db.prepare('DELETE FROM games WHERE received < ?').bind(oldest.slice(0, 7)).run()
  await db.prepare('DELETE FROM days WHERE day < ?').bind(today).run()
  const id = secret()
  const key = secret()
  await db.prepare('INSERT INTO games (id, key_hash, received, game) VALUES (?, ?, ?, ?)').bind(id, await hashOf(key), today.slice(0, 7), JSON.stringify(game)).run()
  return answer(201, { id, key })
}
