/**
 * Position of seat `index` (0-based) out of `total` seats, as percentages
 * of the container. Seat 0 is at the top, then clockwise.
 */
export function seatPosition(
  index: number,
  total: number,
  radiusX = 43,
  radiusY = 42,
): { left: number; top: number } {
  // Angle in radians; subtracting a quarter turn puts seat 0 at the top.
  const angle = (2 * Math.PI * index) / total - Math.PI / 2
  return {
    left: 50 + radiusX * Math.cos(angle),
    top: 50 + radiusY * Math.sin(angle),
  }
}
const SQUIRCLE_POWER = 4 // 2 is an ellipse; higher is squarer with round corners
const SAMPLES = 1440

// Points around a squircle, from the top clockwise, with the distance along it so far.
// Built once per shape (width/height ratio), since it only depends on that.
const pathCache = new Map<string, { x: number; y: number; along: number }[]>()
function squirclePath(radiusX: number, radiusY: number) {
  const key = `${radiusX.toFixed(3)}:${radiusY.toFixed(3)}`
  const cached = pathCache.get(key)
  if (cached) return cached
  const e = 2 / SQUIRCLE_POWER
  const path: { x: number; y: number; along: number }[] = []
  let along = 0
  for (let i = 0; i <= SAMPLES; i++) {
    const t = (2 * Math.PI * i) / SAMPLES - Math.PI / 2
    const c = Math.cos(t)
    const s = Math.sin(t)
    const x = radiusX * Math.sign(c) * Math.abs(c) ** e
    const y = radiusY * Math.sign(s) * Math.abs(s) ** e
    if (i > 0) along += Math.hypot(x - path[i - 1].x, y - path[i - 1].y)
    path.push({ x, y, along })
  }
  if (pathCache.size > 50) pathCache.clear()
  pathCache.set(key, path)
  return path
}

/**
 * Like seatPosition, but around a rounded square, with the seats evenly spaced along it.
 * Big groups fit better this way: neighbours sit side by side or one above the other,
 * instead of crowding each other diagonally as they do round the corners of an ellipse.
 * radiusX and radiusY are given in the same units, so pass them in rem, not percent.
 */
export function squirclePosition(
  index: number,
  total: number,
  radiusX: number,
  radiusY: number,
  turn = 0, // in seats: 0.5 starts half a seat clockwise from the top
): { x: number; y: number } {
  const path = squirclePath(radiusX, radiusY)
  const target = (path[path.length - 1].along * (index + turn)) / total
  let lo = 0
  let hi = path.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (path[mid].along < target) lo = mid + 1
    else hi = mid
  }
  // Points are spread unevenly along the curve, so go part of the way to the next one.
  const prev = path[Math.max(0, lo - 1)]
  const next = path[lo]
  const span = next.along - prev.along
  const f = span > 0 ? (target - prev.along) / span : 0
  return { x: prev.x + (next.x - prev.x) * f, y: prev.y + (next.y - prev.y) * f }
}
