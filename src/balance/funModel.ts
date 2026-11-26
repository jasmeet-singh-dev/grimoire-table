import type { HistoryGame } from '../store/history'
import { ratingKey } from '../store/ratings'
import type { Bag } from '../game/setup'
import type { Script } from '../types'

// Which characters your group's best games had. From the star ratings you give games:
// a character's "fun" is how far above or below your average the games with it were
// rated, shrunk towards zero until there are enough games to trust it (with 1 game it
// counts a quarter; with 9, three quarters). Pooled across scripts, by character and team.

const SHRINK = 3 // games' worth of "average" every character starts with

export interface FunModel {
  average: number // your average star rating
  rated: number // how many rated games it learned from
  bonus: Map<string, { stars: number; games: number }> // per character: stars above average
}

export function funModel(history: HistoryGame[]): FunModel {
  const rated = history.filter((g) => g.rating !== undefined)
  const average = rated.length ? rated.reduce((n, g) => n + g.rating!, 0) / rated.length : 3
  const sums = new Map<string, { total: number; games: number }>()
  for (const g of rated) {
    // Each character once per game, however many copies were in it.
    for (const key of new Set(g.seats.map((s) => ratingKey(s.roleId, s.teamId)))) {
      const x = sums.get(key) ?? { total: 0, games: 0 }
      x.total += g.rating! - average
      x.games++
      sums.set(key, x)
    }
  }
  const bonus = new Map([...sums].map(([k, x]) => [k, { stars: x.total / (x.games + SHRINK), games: x.games }]))
  return { average, rated: rated.length, bonus }
}

/** The fun of a bag (sum over its characters), and the ones that stand out, for reasons. */
export function funOf(model: FunModel, script: Script, bag: Bag): { stars: number; liked: string[]; disliked: string[] } {
  let stars = 0
  const liked: string[] = []
  const disliked: string[] = []
  for (const id of new Set(bag)) {
    const role = script.roles.find((r) => r.id === id)
    if (!role) continue
    const b = model.bonus.get(ratingKey(role.id, role.teamId))
    if (!b) continue
    stars += b.stars
    if (b.stars >= 0.3) liked.push(role.name)
    if (b.stars <= -0.3) disliked.push(role.name)
  }
  return { stars, liked, disliked }
}
