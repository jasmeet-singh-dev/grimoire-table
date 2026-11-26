import { describe, expect, it } from 'vitest'
import { seatPosition } from '../../src/utils/circle'

describe('seatPosition', () => {
  it('puts seat 0 at the top centre', () => {
    const p = seatPosition(0, 10)
    expect(p.left).toBeCloseTo(50)
    expect(p.top).toBeCloseTo(8) // 50 minus the default vertical radius 42
  })

  it('goes clockwise: with 4 seats they sit top, right, bottom, left', () => {
    const seats = [0, 1, 2, 3].map((i) => seatPosition(i, 4))
    expect(seats[1].left).toBeCloseTo(93)
    expect(seats[1].top).toBeCloseTo(50)
    expect(seats[2].left).toBeCloseTo(50)
    expect(seats[2].top).toBeCloseTo(92)
    expect(seats[3].left).toBeCloseTo(7)
    expect(seats[3].top).toBeCloseTo(50)
  })

  it('is left-right symmetric (seat 3 and seat 9 of 12 are mirror images)', () => {
    const a = seatPosition(3, 12)
    const b = seatPosition(9, 12)
    expect(a.left + b.left).toBeCloseTo(100)
    expect(a.top).toBeCloseTo(b.top)
  })

  it('a single seat sits at the top', () => {
    expect(seatPosition(0, 1).left).toBeCloseTo(50)
    expect(seatPosition(0, 1).top).toBeCloseTo(8)
  })

  it('respects custom radii (radiusX = 0 puts every seat on the centre line)', () => {
    for (let i = 0; i < 6; i++) {
      expect(seatPosition(i, 6, 0, 40).left).toBeCloseTo(50)
    }
  })

  it('returns NaN for zero seats, so callers must never pass 0', () => {
    // 0 divided by 0 is NaN. The store keeps the count between 5 and 20.
    expect(Number.isNaN(seatPosition(0, 0).left)).toBe(true)
  })
})