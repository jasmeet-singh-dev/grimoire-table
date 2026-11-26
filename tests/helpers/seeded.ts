/** A small repeatable random-number generator for tests: the same seed gives the same numbers. */
export const seeded = (seed: number) => {
  let s = seed
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280)
}
