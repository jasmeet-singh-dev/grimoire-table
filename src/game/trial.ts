import type { Nomination } from './voting'

/** One player's vote in a trial: who they want lynched. */
export interface TrialVote {
  day: number
  voterId: string
  nomineeId: string
}

/**
 * The two players with the most nominations go on trial. A tie for second place puts
 * everyone tied on trial (so nobody is left out unfairly). Nobody without nominations.
 */
export function onTrial(today: Nomination[]): string[] {
  const ranked = today
    .filter((n) => n.voterIds.length > 0)
    .map((n, i) => ({ id: n.nomineeId, count: n.voterIds.length, i }))
    .sort((a, b) => b.count - a.count || a.i - b.i)
  if (ranked.length <= 2) return ranked.map((r) => r.id)
  const cutoff = ranked[1].count
  return ranked.filter((r, i) => i < 2 || r.count === cutoff).map((r) => r.id)
}

/** The trial's result: the one with the most votes is lynched; a tie means nobody. */
export function trialResult(accused: string[], votes: TrialVote[]): { nomineeId: string | null; counts: Record<string, number>; tied: boolean } {
  const counts: Record<string, number> = Object.fromEntries(accused.map((id) => [id, 0]))
  for (const v of votes) if (v.nomineeId in counts) counts[v.nomineeId]++
  const best = Math.max(0, ...Object.values(counts))
  const top = accused.filter((id) => counts[id] === best)
  if (best === 0) return { nomineeId: null, counts, tied: false }
  return top.length === 1 ? { nomineeId: top[0], counts, tied: false } : { nomineeId: null, counts, tied: true }
}
