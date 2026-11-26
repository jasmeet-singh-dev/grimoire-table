// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { HistoryGame } from '../../src/store/history'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const game: HistoryGame = {
  id: 'werewolf-abc-2', date: '2026-12-17T20:31:05Z', scriptId: 'werewolf', scriptName: 'Werewolf', winner: 'good', days: 2,
  seats: [{ name: 'Zelda', roleId: 'seer', roleName: 'Seer', teamId: 'villagers', side: 'good', dead: false }, { name: 'Link', roleId: 'werewolf', roleName: 'Werewolf', teamId: 'werewolves', side: 'evil', dead: true }],
}
let root: Root
let calls: { method: string; body?: string }[]
let online: boolean
beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  calls = []
  online = true
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', body: init?.body as string | undefined })
    if (!online) return new Response('<!doctype html>', { status: 404 })
    return new Response(JSON.stringify(init?.method === 'POST' ? { id: 'i', key: 'k' } : init?.method === 'DELETE' ? { ok: true } : { sharing: true }))
  })
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})
const show = async () => {
  const { ShareGame } = await import('../../src/components/panels/ShareGame')
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<ShareGame game={game} />))
}
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.startsWith(text))
const press = (text: string) => act(async () => button(text)!.click())

it('is not there when this site cannot receive games', async () => {
  online = false
  await show()
  expect(button('Share')).toBeUndefined()
})

it('sends nothing until "Send", shows what it will send, and can take it back', async () => {
  await show()
  await press('Share this game')
  expect(calls.map((c) => c.method)).toEqual(['GET'])
  const shown = document.querySelector('pre')!.textContent!
  await press('Cancel')
  expect(calls).toHaveLength(1)
  await press('Share this game')
  await press('Send')
  const sent = calls.at(-1)!
  expect(sent.method).toBe('POST')
  expect(JSON.parse(sent.body!)).toEqual(JSON.parse(shown)) // exactly what was shown
  expect(sent.body).not.toMatch(/Zelda|Link/)
  expect(document.body.textContent).toContain('Shared')
  await press('Take it back')
  expect(calls.at(-1)).toEqual({ method: 'DELETE', body: JSON.stringify({ id: 'i', key: 'k' }) })
  expect(button('Share this game')).toBeDefined()
  expect(localStorage.getItem('grimoire-shared')).toBe('{}')
})
