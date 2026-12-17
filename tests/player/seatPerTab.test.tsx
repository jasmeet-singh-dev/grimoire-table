// @vitest-environment happy-dom
// A player's page belongs to its tab, and says so when the seat is gone.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PlayerApp } from '../../src/player/PlayerApp'
import { lastSeat, tabSeat, takeSeat } from '../../src/player/seat'
import type { ToClient } from '../../src/net/protocol'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ROOM = 'EMBER-52-K7QM'
let sockets: Socket[]
class Socket {
  static OPEN = 1
  readyState = 1
  sent: { t: string; playerKey?: string }[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  constructor() { sockets.push(this) }
  send(m: string) { this.sent.push(JSON.parse(m)) }
  close() {}
}
const tell = (msg: ToClient) => act(() => sockets.at(-1)!.onmessage!({ data: JSON.stringify(msg) }))
const opened = () => act(() => sockets.at(-1)!.onopen!())
let root: Root
let host: HTMLElement
const show = () => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<PlayerApp />))
}
const boxes = () => [...host.querySelectorAll('input')].map((i) => i.value)

beforeEach(() => {
  sockets = []
  localStorage.clear()
  sessionStorage.clear()
  location.hash = '#/play'
  vi.stubGlobal('WebSocket', Socket)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

const inGame = () => {
  takeSeat({ room: ROOM, name: 'Ana', playerKey: 'k1' })
  show()
  opened()
  tell({ t: 'joined', room: ROOM, playerId: 'p', playerKey: 'k1', admitted: true })
  tell({ t: 'view', public: { scriptName: 'Village of Ash', phase: 'Day 1', isNight: false, alive: 5, votesNeeded: 3, nominations: [], onTheBlock: null, executedToday: null, characters: [], seats: [], ending: null }, me: { seat: 1, character: { name: 'Seer', team: 'Villagers', side: 'good' } } })
  expect(host.textContent).toContain('Village of Ash')
}

it('a new tab starts empty, with no name on it, and does not join by itself', () => {
  takeSeat({ room: ROOM, name: 'Ana', playerKey: 'k1' })
  sessionStorage.clear() // (another tab)
  show()
  expect(boxes()).toEqual(['', ''])
  expect(host.textContent).not.toContain('Ana')
  expect(sockets).toHaveLength(0)
  act(() => [...host.querySelectorAll('button')].find((b) => /Go back to my seat/.test(b.textContent!))!.click())
  opened()
  expect(sockets[0].sent[0]).toMatchObject({ t: 'join', room: ROOM, name: 'Ana', playerKey: 'k1' })
})

it('a reload keeps the seat', () => {
  inGame()
  expect(sockets[0].sent[0]).toMatchObject({ t: 'join', playerKey: 'k1' })
})

it('put out: the game leaves the screen, and it says what happened', () => {
  inGame()
  tell({ t: 'removed', why: 'put out' })
  expect(host.textContent).not.toContain('Village of Ash')
  expect(host.querySelector('[role=alert]')!.textContent).toMatch(/put you out of the game/)
  expect([tabSeat(), lastSeat()]).toEqual([null, null])
})

it('put out while away: at the door again, with nothing of the game', () => {
  inGame()
  tell({ t: 'joined', room: ROOM, playerId: 'p2', playerKey: 'k2', admitted: false })
  expect(host.textContent).toContain('At the door')
  expect(host.textContent).not.toMatch(/Village of Ash|Seer/)
})

it('the seat was opened elsewhere: this page lets go of it and stays out', () => {
  inGame()
  tell({ t: 'replaced' })
  expect(host.textContent).not.toContain('Village of Ash')
  expect(host.querySelector('[role=alert]')!.textContent).toMatch(/another tab/)
  expect(tabSeat()).toBeNull()
  expect(sockets).toHaveLength(1)
})
