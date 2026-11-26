// The whole site on Cloudflare, as one Worker (set up in wrangler.toml):
// the built app (dist/, served by Cloudflare itself), the game rooms at /room, and
// "Share this game" at /api/games. On the Storyteller's laptop, server/room-server.ts does the same.
import { newCode, readCode } from '../src/net/code'
import { ownPage } from '../src/net/ownPage'
import { secureRandom } from '../src/net/rooms'
import { handleGames } from '../src/share/service'
import schema from './schema.sql'
import type { Env } from './types'

export { GameRoom } from './room'

const say = (status: number, text: string) => new Response(text, { status, headers: { 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' } })

/** Passes a connection to its room: /room?room=CODE, or /room for a new one. */
async function room(request: Request, env: Env, url: URL, visitor: string): Promise<Response> {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return say(426, 'This address is for the game itself.')
  if (!ownPage(request.headers.get('origin'), url.host)) return say(403, 'Rooms can only be opened from the grimoire itself.')
  // One connection can try one code, so this also limits guessing.
  if (!(await env.CONNECTIONS.limit({ key: visitor })).success) return say(429, 'Too many connections. Wait a minute.')
  const enter = (code: string, fresh: boolean) =>
    env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(`${url.origin}/room?room=${encodeURIComponent(code)}${fresh ? '&new' : ''}`, request))
  const asked = url.searchParams.get('room')
  if (asked !== null) return enter(readCode(asked.slice(0, 40)), false)
  if (!(await env.NEW_ROOMS.limit({ key: visitor })).success) return say(429, 'Too many new games. Wait a minute.')
  for (let i = 0; i < 5; i++) {
    const answer = await enter(newCode(secureRandom), true)
    if (answer.status !== 409) return answer // (409: the code is in use)
  }
  return say(503, 'No free code. Try again.')
}

let tables: Promise<unknown> | null = null
/** Makes the sharing tables the first time (nothing happens if they are there). */
function ready(db: NonNullable<Env['GAMES']>): Promise<unknown> {
  return (tables ??= db.batch(schema.replace(/--.*$/gm, '').split(';').filter((s) => s.trim()).map((s) => db.prepare(s))).catch((e: unknown) => {
    console.error('Could not make the sharing tables:', e)
    tables = null
  }))
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const visitor = request.headers.get('cf-connecting-ip') ?? ''
    if (url.pathname === '/room') return room(request, env, url, visitor)
    if (url.pathname === '/api/games') {
      if (!env.GAMES) return new Response('{"sharing":false}', { status: 404, headers: { 'Content-Type': 'application/json' } })
      if (request.method !== 'GET') await ready(env.GAMES)
      return handleGames(request, env.GAMES, { visitor, alsoFrom: env.SHARE_FROM ?? '' })
    }
    return say(404, 'Nothing here.')
  },
}
