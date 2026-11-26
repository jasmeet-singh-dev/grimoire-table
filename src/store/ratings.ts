// Your opinion of each character: how strong it is for its own side, from Very bad
// (−2) to Very good (+2). The character value model treats these as evidence, next to
// the simulator, the ability text and your real games.
//
// Keyed by character id and team, because names repeat: Werewolf's Witch is good, the
// another game's Witch may be an evil Minion.

export const RATINGS_STORAGE_KEY = 'grimoire-ratings'

export type Rating = -2 | -1 | 0 | 1 | 2
export const RATING_LABELS: Record<Rating, string> = { [-2]: 'Very bad', [-1]: 'Bad', 0: 'Okay', 1: 'Good', 2: 'Very good' }
export const RATINGS: Rating[] = [-2, -1, 0, 1, 2]

export type Ratings = Record<string, Rating>

export const ratingKey = (roleId: string, teamId: string) => `${roleId}@${teamId}`

const isRating = (v: unknown): v is Rating => v === -2 || v === -1 || v === 0 || v === 1 || v === 2

export function readRatings(raw: unknown): Ratings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: Ratings = {}
  for (const [k, v] of Object.entries(raw).slice(0, 2000)) {
    if (/^[\w-]{1,60}@[\w-]{1,40}$/.test(k) && isRating(v)) out[k] = v
  }
  return out
}

let cache: Ratings | null = null
const listeners = new Set<() => void>()

export function loadRatings(): Ratings {
  if (cache) return cache
  try {
    cache = readRatings(JSON.parse(localStorage.getItem(RATINGS_STORAGE_KEY) ?? '{}'))
  } catch {
    cache = {}
  }
  return cache
}

function replaceRatings(ratings: Ratings): void {
  cache = readRatings(ratings)
  try {
    localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // storage full or blocked: the ratings still apply until the page is closed
  }
  listeners.forEach((l) => l())
}

/** Rate a character, or pass null to remove your rating. */
export function rateCharacter(roleId: string, teamId: string, rating: Rating | null): void {
  const next = { ...loadRatings() }
  if (rating === null) delete next[ratingKey(roleId, teamId)]
  else next[ratingKey(roleId, teamId)] = rating
  replaceRatings(next)
}

export function onRatingsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Forget the in-memory copy (after a restore wrote storage directly). */
export function reloadRatings(): void {
  cache = null
}
