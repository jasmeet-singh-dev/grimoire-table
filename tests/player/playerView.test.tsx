// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicState } from '../../src/game/publicState'
import { CharacterCard } from '../../src/player/CharacterCard'
import { TownCircle } from '../../src/player/TownCircle'
import { TownSky } from '../../src/player/TownSky'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const seat = (n: number, name: string, over = {}) => ({ seat: n, name, dead: false, ghostVote: false, ...over })
const state = (over: Partial<PublicState> = {}): PublicState => ({
  scriptName: 'Village of Ash', phase: 'Day 2', isNight: false, alive: 4, votesNeeded: 2, nominations: [], onTheBlock: null, executedToday: null, characters: [], ending: null,
  seats: [seat(1, 'Ana'), seat(2, 'Bilal', { dead: true, ghostVote: true }), seat(3, 'Chloe'), seat(4, 'Dev'), seat(5, 'Eshan')], ...over,
})

describe("a player's screen", () => {
  let host: HTMLElement
  let root: Root
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })
  const circle = (pub: PublicState, mySeat: number | null = 3, onPick: (seat: number) => void = () => {}) =>
    act(() => root.render(<TownCircle pub={pub} mySeat={mySeat} guesses={{ 4: { lean: 'evil' } }} onPick={onPick} />))
  const places = () => [...host.querySelectorAll<HTMLElement>('.town-seat')]

  it('puts your own seat nearest to you, and the others in seat order', () => {
    circle(state())
    expect(places().map((p) => p.querySelector('.town-name')!.textContent)).toEqual(['Ana', 'Bilal', 'Chloe', 'Dev', 'Eshan'])
    const tops = places().map((p) => parseFloat(p.style.top))
    expect(Math.max(...tops)).toBe(tops[2])
  })

  it('lets you tap anyone but yourself', () => {
    const picked = vi.fn()
    circle(state(), 3, picked)
    const buttons = places().map((p) => p.querySelector('button')!)
    act(() => buttons.forEach((b) => b.click()))
    expect(picked.mock.calls.flat()).toEqual([1, 2, 4, 5])
  })

  it('shows who is on the block, unless two players share that name', () => {
    circle(state({ onTheBlock: 'Dev' }))
    expect(host.querySelectorAll('.town-block')).toHaveLength(1)
    circle(state({ onTheBlock: 'Dev', seats: [seat(1, 'Dev'), seat(2, 'Dev'), seat(3, 'Chloe')] }))
    expect(host.querySelectorAll('.town-block')).toHaveLength(0)
  })

  it('tells screen readers about a ghost vote', () => {
    circle(state())
    expect(places()[1].textContent).toContain('still has a ghost vote')
  })

  it("a dead player's window goes dark", () => {
    act(() => root.render(<TownSky night seats={state().seats} />))
    expect(host.querySelectorAll('.town-window')).toHaveLength(4)
    expect(host.querySelectorAll('.town-window-dark')).toHaveLength(1)
  })

  it('nightfall is the same sky changing, so the sun can set and the moon rise', () => {
    act(() => root.render(<TownSky night={false} seats={state().seats} />))
    const [sky, sun, moon] = ['.town-sky', '.town-sun', '.town-moon'].map((q) => host.querySelector(q)!)
    expect(sky.classList).toContain('town-sky-day')
    act(() => root.render(<TownSky night seats={state().seats} />))
    expect(sky.classList).toContain('town-sky-night')
    expect([host.querySelector('.town-sun'), host.querySelector('.town-moon')]).toEqual([sun, moon])
  })

  it('a face-down card gives nothing away', () => {
    const character = { name: 'Viper', team: 'Minions', side: 'evil' as const, ability: 'Each night, choose a player.' }
    const look = vi.fn()
    act(() => root.render(<CharacterCard character={character} looking={false} onLook={look} />))
    expect(host.innerHTML).not.toMatch(/viper|minion|evil|choose a player/i)
    act(() => host.querySelector('button')!.click())
    expect(look).toHaveBeenCalledWith(true)
    act(() => root.render(<CharacterCard character={character} looking onLook={look} />))
    expect(host.textContent).toContain('Viper')
  })
})
