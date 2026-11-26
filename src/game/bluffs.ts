import { CLOCKTOWER_BLUFFS } from '../data/clocktower'
import type { Player, Role, Script } from '../types'

export const BLUFF_COUNT = 3

// How good a character is as a Demon bluff, when nothing more is known (see CLOCKTOWER_BLUFFS).
const DEFAULT_STRENGTH = 2

function bluffStrength(role: Role): number {
  return CLOCKTOWER_BLUFFS[role.id.toLowerCase().replace(/[^a-z0-9]/g, '')] ?? DEFAULT_STRENGTH
}

/** A short label for the bluff menu. */
export function bluffLabel(role: Role): 'Strong' | 'OK' | 'Weak' {
  const n = bluffStrength(role)
  return n >= 4 ? 'Strong' : n >= 2 ? 'OK' : 'Weak'
}

/**
 * Good characters the Demon could claim: nobody has them (or was shown them, like the
 * Drunk's token). Townsfolk always; Outsiders only when something in play adds
 * Outsiders (the Baron), because otherwise an Outsider claim breaks the count.
 * Characters nobody would ever claim (the Drunk) are left out.
 */
export function bluffCandidates(script: Script, players: Player[]): Role[] {
  const inPlay = new Set(players.flatMap((p) => [p.roleId, p.shownRoleId]))
  const extraOutsiders = players.some((p) =>
    script.roles.find((r) => r.id === p.roleId)?.setupOutsiders?.some((n) => n > 0),
  )
  return script.roles.filter(
    (r) =>
      !inPlay.has(r.id) &&
      !r.seesAs &&
      (r.teamId === 'townsfolk' || (r.teamId === 'outsiders' && extraOutsiders)),
  )
}

/** Bluffs are only worked out once every seat has a character. */
export function everyoneAssigned(players: Player[]): boolean {
  return players.length > 0 && players.every((p) => p.roleId !== null)
}

/** Candidates from strongest to weakest; equal strength in random order. */
export function rankedBluffs(script: Script, players: Player[], random = Math.random): Role[] {
  return bluffCandidates(script, players)
    .map((r) => ({ r, key: random() }))
    .sort((a, b) => bluffStrength(b.r) - bluffStrength(a.r) || a.key - b.key)
    .map(({ r }) => r)
}

/**
 * The strongest 3 bluffs available. `avoid` (e.g. the current bluffs) is skipped
 * where possible, for "give me different ones"; it is only used to fill up.
 */
export function suggestBluffs(script: Script, players: Player[], random = Math.random, avoid: string[] = []): string[] {
  const ranked = rankedBluffs(script, players, random)
  const fresh = ranked.filter((r) => !avoid.includes(r.id))
  const reused = ranked.filter((r) => avoid.includes(r.id))
  return [...fresh, ...reused].slice(0, BLUFF_COUNT).map((r) => r.id)
}

/** The strongest available character to put in one slot, not clashing with the others. */
export function replacementBluff(script: Script, players: Player[], others: (string | null)[], random = Math.random): string | null {
  return rankedBluffs(script, players, random).find((r) => !others.includes(r.id))?.id ?? null
}
