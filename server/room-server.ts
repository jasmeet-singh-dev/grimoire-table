// The game server for the Storyteller's laptop: serves the grimoire (the built app in dist/)
// and the game rooms (WebSocket at /room) on one address, so players on the same Wi-Fi open
// that address on their phones.
//
//   npm run play            (builds the app, then starts this on port 8787)
//   PORT=9000 npm run play  (another port)
//   npm run play:share      (also turns on "Share this game", saving to SHARE_DB on this computer: to try it)

import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { Rooms } from '../src/net/rooms'
import { ownPage } from '../src/net/ownPage'
import { MAX_MESSAGE_BYTES } from '../src/net/protocol'
import { handleGames, MAX_GAME_BYTES } from '../src/share/service'

const PORT = Number(process.env.PORT ?? 8787)
const DIST = resolve(import.meta.dirname, '..', 'dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.txt': 'text/plain',
  '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
}
// Vite's build names (dist/assets/) change whenever the file does, so they can be cached for good;
// everything else (the page, the welcome screen's models and sounds) is checked each time.
const HASHED = join(DIST, 'assets') + sep

const rooms = new Rooms()
setInterval(() => rooms.sweep(), 600_000).unref()

// Sent with every file: no guessing file types, no other site showing the app inside a frame, and
// no telling other sites the address (it can hold a room code).
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
}

/** The path asked for, or null if the address is malformed ("/%", "//"): it must never stop the server. */
function pathOf(address: string): string | null {
  try {
    return decodeURIComponent(new URL(address, 'http://x').pathname)
  } catch {
    return null
  }
}

const shareDb = process.env.SHARE_DB ? (await import('./share-db')).localDb(process.env.SHARE_DB) : null

/** "Share this game", as Cloudflare answers it (cloudflare/worker.ts). */
async function share(db: NonNullable<typeof shareDb>, req: IncomingMessage, res: ServerResponse) {
  let body = ''
  for await (const part of req) {
    body += part
    if (body.length > MAX_GAME_BYTES) break // (one byte over is enough to be refused)
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
  const answer = await handleGames(new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method, headers: { 'content-type': req.headers['content-type'] ?? '', ...(req.headers.origin && { origin: req.headers.origin }) }, ...(hasBody && { body }),
  }), db, { visitor: req.socket.remoteAddress })
  res.writeHead(answer.status, { ...SECURITY, ...Object.fromEntries(answer.headers) }).end(await answer.text())
}

/** An address only a home or office network can reach. */
const isLocal = (ip: string) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(ip)

/** This computer's addresses, a home Wi-Fi's first. */
function lanAddresses(): string[] {
  const all = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|vboxnet|vethernet)/i.test(name)) // (inside this computer only)
    .flatMap(([, list]) => list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address)
  const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : isLocal(ip) ? 2 : 3)
  return all.sort((a, b) => rank(a) - rank(b))
}

export const server = createServer((req, res) => {
  const path = pathOf(req.url ?? '/')
  if (shareDb && path === '/api/games') {
    share(shareDb, req, res).catch(() => { if (!res.headersSent) res.writeHead(400, SECURITY); res.end() })
    return
  }
  if (path === '/api/address') {
    // For the invite link, when the Storyteller opened the page as "localhost". Never a public
    // address; without a home one, `why` says what the network is: 'public' (a university or
    // eduroam Wi-Fi, which keeps devices apart) or 'none' (no network).
    const all = lanAddresses()
    const ip = all.find(isLocal)
    const answer = ip ? { address: `http://${ip}:${req.socket.localPort}` } : { address: null, why: all.length ? 'public' : 'none' }
    res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(answer))
    return
  }
  if (path === null || path.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain', ...SECURITY }).end('Not an address.')
    return
  }
  const file = normalize(join(DIST, path === '/' ? 'index.html' : path))
  // Only files inside dist/ are served.
  const inside = file.startsWith(DIST + sep) && existsSync(file) && statSync(file).isFile()
  const target = inside ? file : join(DIST, 'index.html')
  if (!existsSync(target)) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Build the app first: npm run build')
    return
  }
  res.writeHead(200, { ...SECURITY, 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream', 'Cache-Control': target.startsWith(HASHED) ? 'public, max-age=31536000, immutable' : 'no-cache' })
  createReadStream(target).pipe(res)
})

const sockets = new WebSocketServer({
  server, path: '/room', maxPayload: MAX_MESSAGE_BYTES,
  verifyClient: ({ origin, req }: { origin?: string; req: { headers: { host?: string } } }) => ownPage(origin, req.headers.host),
})
sockets.on('connection', (ws: WebSocket, req) => {
  const conn = { address: req.socket.remoteAddress, send: (msg: object) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg)) }
  ws.on('error', () => ws.terminate()) // (a message too big, a broken frame: that device only)
  ws.on('message', (data) => rooms.handleText(conn, data.toString()))
  ws.on('close', () => rooms.closed(conn))
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Grimoire game server is running.\n`)
  console.log(`  On this computer:   http://localhost:${PORT}`)
  const home = lanAddresses().filter(isLocal)
  for (const ip of home) console.log(`  Players (same Wi-Fi): http://${ip}:${PORT}`)
  if (!home.length) console.log(`\n  Phones can't reach this computer on this network: it has no home Wi-Fi address (a university\n  or eduroam Wi-Fi keeps devices apart). Turn on your phone's hotspot and join it with this\n  computer, then start again; or use the hosted site.`)
  const open = lanAddresses().filter((ip) => !isLocal(ip))
  if (open.length) console.log(`\n  Careful: this computer is also directly on the internet (${open.join(', ')}), so unless a firewall\n  stops them, strangers can open this page too. For players elsewhere, use the hosted site.`)
  console.log(`\n  Open it, choose "Open the Grimoire", then "Players" to host. Stop with Ctrl+C.\n`)
})
