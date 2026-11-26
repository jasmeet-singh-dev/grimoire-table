// Seeded randomness shared by the setup, the balance simulator and the lab engines. The
// Python simulation (ml/grimoire_sim/rand.py) reproduces these exactly, draw for draw.

export type Rng = () => number

/** A 32-bit linear congruential generator in 0…1: fast, and identical in Python. */
export function seededRandom(seed: number): Rng {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

/** A shuffled copy (Fisher–Yates, from the end). */
export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** One at random (it still draws a number from an empty list). */
export const pick = <T>(items: T[], rng: Rng): T | undefined => items[Math.floor(rng() * items.length)]

/** A standard normal draw (Box–Muller). */
export function gauss(rng: Rng): number {
  const u = Math.max(1e-9, rng())
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}
