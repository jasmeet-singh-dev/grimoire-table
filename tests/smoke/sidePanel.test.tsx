// @vitest-environment happy-dom
// The Storyteller's slider, the New game button, and the report only once a game runs.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../src/app/App'
import { useGameStore } from '../../src/store/gameStore'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
const s = () => useGameStore.getState()
const show = () => {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<App />))
}
const button = (text: RegExp) => [...document.querySelectorAll('button')].find((b) => text.test(b.textContent!.trim()))
const press = (text: RegExp) => act(() => button(text)!.click())
const panel = () => document.querySelector<HTMLElement>('#side-panel')!
const title = () => [...panel().querySelectorAll<HTMLElement>(':scope > div:not([hidden]) h2')].map((h) => h.textContent!.trim()).join()

beforeEach(() => {
  localStorage.clear()
  act(() => {
    s().resetGame()
    s().setScript('werewolf')
  })
})
afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

it('opens one panel at a time, closes, and stays closed next time', () => {
  show()
  expect(title()).toMatch(/Setup advisor/i)
  press(/Bag$/)
  expect(title()).toMatch(/bag/i)
  press(/Bag$/) // the same tab again
  expect(panel().hidden).toBe(true)
  act(() => root.unmount())
  show()
  expect(panel().hidden).toBe(true)
  press(/Tools$/)
  expect(title()).toBe('Tools')
})

it('turns to the new phase, unless it is closed', () => {
  show()
  act(() => s().advancePhase())
  expect(title()).toMatch(/First night/i)
  act(() => document.querySelector<HTMLButtonElement>('[aria-label="Hide panel"]')!.click())
  act(() => s().advancePhase())
  expect(panel().hidden).toBe(true)
  press(/Day$/)
  expect(title()).toMatch(/Nominations/i)
})

it('has the report only for a game that runs or is over', () => {
  show()
  expect(button(/report|End game/i)).toBeUndefined()
  act(() => s().advancePhase())
  expect(button(/^End game$/)).toBeDefined()
  act(() => s().setWinner('good'))
  expect(button(/^Game report$/)).toBeDefined()
})

it('starts a new game from the top bar, after asking', () => {
  show()
  act(() => {
    s().setPlayerName(s().players[0].id, 'Ana')
    s().advancePhase()
  })
  window.confirm = () => false
  press(/^New game$/)
  expect(s().phase.kind).toBe('night')
  window.confirm = () => true
  press(/^New game$/)
  expect(s().phase.kind).toBe('setup')
  expect(s().players[0].name).toBe('')
})
