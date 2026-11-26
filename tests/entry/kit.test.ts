// The welcome scene moves the same at any frame rate: one second looks alike on 30, 60 and 144 Hz.
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) })
const { approach, motes } = await import('../../src/entry/scenes/kit')

describe('motion and frame rate', () => {
  it('eases to the same place', () => {
    const after = (fps: number) => { let v = 0; for (let i = 0; i < fps; i++) v = approach(v, 1, 1 / fps, 3); return v }
    for (const fps of [20, 30, 144]) expect(after(fps)).toBeCloseTo(after(60), 10)
  })

  it('drifts the dust as far', () => {
    const drift = (fps: number) => {
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
      const dust = motes(1, [1, 1, 1], [0, 0, 0], 0xffffff, 1, 0)
      random.mockRestore()
      for (let i = 1; i <= fps; i++) dust.update(i / fps, 1 / fps)
      return dust.points.geometry.attributes.position.getX(0)
    }
    expect(drift(60)).toBeGreaterThan(0.01)
    expect(Math.abs(drift(144) / drift(60) - 1)).toBeLessThan(0.05)
  })
})
