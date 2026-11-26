// The game server against bad input: nothing one device sends may stop the game for the others.
import type { AddressInfo } from 'node:net'
import { connect } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'

let port = 0
let close = () => {}
beforeAll(async () => {
  process.env.PORT = '0'
  const { server } = await import('../../server/room-server')
  if (!server.listening) await new Promise((r) => server.once('listening', r))
  port = (server.address() as AddressInfo).port
  close = () => server.close()
})
afterAll(() => close())

/** The answer to a request written by hand (fetch would tidy a malformed address). */
const raw = (path: string) => new Promise<string>((done) => {
  let out = ''
  const c = connect(port, '127.0.0.1', () => c.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`))
  c.on('data', (d) => (out += d)).on('close', () => done(out)).on('error', () => done(out))
})
const open = (origin?: string) => new Promise<WebSocket | null>((done) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/room`, origin ? { origin } : {})
  ws.on('open', () => done(ws)).on('error', () => done(null))
})
const ask = (ws: WebSocket, text: string) => new Promise<{ t: string }>((done) => {
  ws.once('message', (m) => done(JSON.parse(String(m))))
  ws.send(text)
})
const alive = async () => {
  const ws = (await open())!
  const answer = await ask(ws, '{"t":"ping"}')
  ws.close()
  return answer.t === 'pong'
}

describe('the game server', () => {
  it('gives players a home-network address or none, never a public one', async () => {
    const { address } = JSON.parse((await raw('/api/address')).split('\r\n\r\n')[1].match(/\{.*\}/)![0]) as { address: string | null }
    if (address !== null) expect(address).toMatch(/^http:\/\/(192\.168|10|172\.(1[6-9]|2\d|3[01]))\.[\d.]+:\d+$/)
  })

  it.each(['/%', '//', '/%E0%A4%A', 'http://[', '/%00'])('answers a malformed address (%s) and goes on', async (path) => {
    expect(await raw(path)).toMatch(/^HTTP\/1\.1 400/)
    expect(await alive()).toBe(true)
  })

  it('goes on after a message too big, or with fields of the wrong kind', async () => {
    const big = (await open())!
    const closed = new Promise((r) => big.on('close', r))
    big.send('x'.repeat(400_000))
    await closed
    const odd = (await open())!
    expect(await ask(odd, '{"t":"join","room":{"toString":1}}')).toMatchObject({ t: 'error' })
    odd.close()
    expect(await alive()).toBe(true)
  })

  it("lets only its own pages open a room connection", async () => {
    expect(await open('https://example.org')).toBeNull()
    const own = await open(`http://127.0.0.1:${port}`)
    expect(own).not.toBeNull()
    own!.close()
  })

  it('never sends a file from outside the built app', async () => {
    for (const path of ['/../package.json', '/..%2f..%2fpackage.json', '/%2e%2e/package.json']) expect(await raw(path)).not.toContain('"name": "grimoire"')
  })
})
