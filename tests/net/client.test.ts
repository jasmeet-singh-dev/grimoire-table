// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RoomClient, roomUrl } from '../../src/net/client'

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 1
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  closed = false
  url: string
  constructor(url: string) { this.url = url; FakeSocket.all.push(this) }
  send(m: string) { this.sent.push(m) }
  close() { this.closed = true }
}
beforeEach(() => {
  FakeSocket.all = []
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('names the room in the address, as it is at that moment', () => {
  let room: string | null = 'EMBER-52-K7QM'
  const c = new RoomClient(() => roomUrl(room), () => {}, () => {}, () => {})
  expect(FakeSocket.all[0].url).toMatch(/\/room\?room=EMBER-52-K7QM$/)
  room = null
  c.reconnect()
  vi.advanceTimersByTime(500)
  expect(FakeSocket.all[1].url).toMatch(/\/room$/)
  c.close()
})

it('notices a connection that died without a word', () => {
  const c = new RoomClient(() => roomUrl(), () => {}, () => {}, () => {})
  const [first] = FakeSocket.all
  first.onopen!()
  vi.advanceTimersByTime(30_000)
  expect(first.sent).toEqual(['{"t":"ping"}'])
  first.onmessage!({ data: '{"t":"pong"}' })
  vi.advanceTimersByTime(30_000)
  expect(first.closed).toBe(false)
  vi.advanceTimersByTime(31_000) // no answer this time
  expect(first.closed).toBe(true)
  expect(FakeSocket.all).toHaveLength(2)
  c.close()
  vi.advanceTimersByTime(100_000)
  expect(FakeSocket.all).toHaveLength(2)
})
