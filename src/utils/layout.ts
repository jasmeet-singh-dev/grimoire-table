import { seatPosition, squirclePosition } from './circle'

// Sizes in rem, so they scale together with the text-size setting.
// A seat is: name label + round token + reminder row, and a little room around it.
export const TOKEN_SIZE_REM = 5.5 // full size, when there is room for it
export const MIN_TOKEN_REM = 2.75
const LABEL_AND_REMINDERS_REM = 3.5 // the name above the token and the reminder row below
const COMPACT_LABEL_AND_REMINDERS_REM = 2.75 // smaller name and reminder discs under small tokens
export const COMPACT_BELOW_REM = 4.5 // tokens smaller than this use the compact seat
const SEAT_EXTRA_WIDTH_REM = 1
const EDGE_PADDING_REM = 1
const GAP_REM = 0.5 // smallest gap between two seats
const MIN_WIDTH_REM = 20
const MIN_HEIGHT_REM = 28

export interface CircleLayout {
  widthRem: number
  heightRem: number
  seatWidthRem: number
  seatHeightRem: number
  tokenRem: number
  shape: 'ellipse' | 'squircle' // squircle: a rounded square, for big groups in little room
  turn: number // squircle only: seats moved this many places clockwise (0 or 0.5)
}

/** The size a circle would like, with full-size tokens. */
function preferred(total: number): { widthRem: number; heightRem: number } {
  if (total <= 10) return { widthRem: 56, heightRem: 46 }
  if (total <= 14) return { widthRem: 64, heightRem: 60 }
  return { widthRem: 76, heightRem: 80 }
}

function withToken(
  widthRem: number,
  heightRem: number,
  tokenRem: number,
  shape: CircleLayout['shape'] = 'ellipse',
  turn = 0,
): CircleLayout {
  return {
    shape,
    turn,
    widthRem,
    heightRem,
    tokenRem,
    seatWidthRem: tokenRem + SEAT_EXTRA_WIDTH_REM,
    seatHeightRem: tokenRem + (tokenRem < COMPACT_BELOW_REM ? COMPACT_LABEL_AND_REMINDERS_REM : LABEL_AND_REMINDERS_REM),
  }
}

/** Radii (in % of the container) chosen so that every seat stays fully inside it. */
function circleRadii(layout: CircleLayout): { radiusX: number; radiusY: number } {
  const marginX = layout.seatWidthRem / 2 + EDGE_PADDING_REM
  const marginY = layout.seatHeightRem / 2 + EDGE_PADDING_REM
  return {
    radiusX: 50 - (100 * marginX) / layout.widthRem,
    radiusY: 50 - (100 * marginY) / layout.heightRem,
  }
}

/** Seat centres in rem, from the top-left corner of the circle area. */
export function seatCentres(total: number, layout: CircleLayout): { x: number; y: number }[] {
  const { radiusX, radiusY } = circleRadii(layout)
  return Array.from({ length: total }, (_, i) => {
    if (layout.shape === 'squircle') {
      const rx = (radiusX / 100) * layout.widthRem
      const ry = (radiusY / 100) * layout.heightRem
      const p = squirclePosition(i, total, rx, ry, layout.turn)
      return { x: layout.widthRem / 2 + p.x, y: layout.heightRem / 2 + p.y }
    }
    const p = seatPosition(i, total, radiusX, radiusY)
    return { x: (p.left / 100) * layout.widthRem, y: (p.top / 100) * layout.heightRem }
  })
}

/** Seat positions as percentages of the circle area, for placing them on screen. */
export function seatPercents(total: number, layout: CircleLayout): { left: number; top: number }[] {
  return seatCentres(total, layout).map((c) => ({ left: (100 * c.x) / layout.widthRem, top: (100 * c.y) / layout.heightRem }))
}

/** True when no two seats overlap (each seat is a box: seat width × seat height). */
export function seatsFit(total: number, layout: CircleLayout): boolean {
  const c = seatCentres(total, layout)
  for (let a = 0; a < total; a++) {
    for (let b = a + 1; b < total; b++) {
      const clearX = Math.abs(c[a].x - c[b].x) - layout.seatWidthRem
      const clearY = Math.abs(c[a].y - c[b].y) - layout.seatHeightRem
      if (Math.max(clearX, clearY) < GAP_REM) return false
    }
  }
  return true
}

/**
 * The circle for this many players, fitted into the room on screen (in rem; leave the
 * room out, or pass 0, before it has been measured). With enough room it is the full-size
 * circle; with less, the circle shrinks to fit and the tokens get smaller as needed,
 * so every seat stays on screen and can be tapped.
 */
export function circleLayout(total: number, roomWidthRem = 0, roomHeightRem = 0): CircleLayout {
  const want = preferred(total)
  const width = roomWidthRem > 0 ? Math.max(MIN_WIDTH_REM, Math.min(want.widthRem, roomWidthRem)) : want.widthRem
  const tall = width * (want.heightRem / want.widthRem)
  const height = roomHeightRem > 0 ? Math.max(MIN_HEIGHT_REM, Math.min(tall, roomHeightRem)) : tall

  // The biggest tokens that fit; a circle when it does as well as the rounded square.
  for (let token = TOKEN_SIZE_REM; token >= MIN_TOKEN_REM; token -= 0.25) {
    // Seats half a place round sometimes miss the corners better.
    for (const [shape, turn] of [['ellipse', 0], ['squircle', 0], ['squircle', 0.5]] as const) {
      const layout = withToken(width, height, token, shape, turn)
      if (seatsFit(total, layout)) return layout
    }
  }
  // Too little room even for the smallest tokens: let the circle grow taller instead.
  for (let h = height; h < height * 3; h += 2) {
    for (const turn of [0, 0.5]) {
      const layout = withToken(width, h, MIN_TOKEN_REM, 'squircle', turn)
      if (seatsFit(total, layout)) return layout
    }
  }
  return withToken(width, height * 3, MIN_TOKEN_REM, 'squircle')
}
