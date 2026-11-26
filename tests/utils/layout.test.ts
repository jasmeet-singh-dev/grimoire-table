import { describe, expect, it } from 'vitest'
import { MAX_PLAYERS, MIN_PLAYERS } from '../../src/store/gameStore'
import { MIN_TOKEN_REM, TOKEN_SIZE_REM, circleLayout, seatCentres, seatsFit } from '../../src/utils/layout'

const counts = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

// Room for the circle (in rem) on some real screens: the column beside the side panel
// on a laptop, a tablet held upright, a phone, and plenty of room.
const screens = {
  'big screen': [0, 0],
  laptop: [52, 49],
  tablet: [62, 84],
  phone: [23, 44],
} as const
const everyCase = Object.entries(screens).flatMap(([screen, [w, h]]) => counts.map((total) => ({ screen, w, h, total })))

describe('circle layout on every screen, for every player count', () => {
  it('no two seats overlap', () => {
    expect(everyCase.filter(({ w, h, total }) => !seatsFit(total, circleLayout(total, w, h)))).toEqual([])
  })

  it('every seat is inside the circle, and the circle fits the width', () => {
    const outside = everyCase.filter(({ w, h, total }) => {
      const layout = circleLayout(total, w, h)
      if (w > 0 && layout.widthRem > Math.max(w, 20)) return true
      return seatCentres(total, layout).some((c) =>
        c.x - layout.seatWidthRem / 2 < 0 || c.x + layout.seatWidthRem / 2 > layout.widthRem ||
        c.y - layout.seatHeightRem / 2 < 0 || c.y + layout.seatHeightRem / 2 > layout.heightRem)
    })
    expect(outside).toEqual([])
  })

  it('tokens stay big enough to tap', () => {
    expect(everyCase.filter(({ w, h, total }) => circleLayout(total, w, h).tokenRem < MIN_TOKEN_REM)).toEqual([])
  })
})

describe('circle layout with room to spare', () => {
  it('keeps full-size tokens for every group size', () => {
    for (const total of counts) expect(circleLayout(total).tokenRem).toBe(TOKEN_SIZE_REM)
  })

  it('a laptop fits every group up to 20 on one screen, with good-sized tokens', () => {
    for (const total of counts) {
      const layout = circleLayout(total, 52, 49)
      expect(layout.heightRem).toBeLessThanOrEqual(49)
      expect(layout.tokenRem, `${total} players`).toBeGreaterThanOrEqual(3.5)
    }
  })

  it('small groups keep the round table', () => {
    for (let total = MIN_PLAYERS; total <= 10; total++) expect(circleLayout(total, 52, 49).shape).toBe('ellipse')
  })
})
