import type { Player, Script } from '../types'
import { isImpaired } from './nightOutcome'

export interface Nomination {
  id: string
  day: number
  nominatorId: string
  nomineeId: string
  voterIds: string[]
  seconderId?: string | null // 'seconded' days: who seconded it (no vote until someone does)
}

/** The votes on a nomination, with an elected Mayor's (Werewolf option) counting twice. */
export function weightedVotes(counted: string[], mayorId: string | null | undefined): number {
  return counted.length + (mayorId && counted.includes(mayorId) ? 1 : 0)
}

/**
 * Werewolf: the same words to every player who dies, Hunter or not, so the words give
 * nothing away. Only a Hunter answers by pointing at someone.
 */
export const lastWords = (name: string) => `${name}, you have died. If your card lets you act when you die, do it now: point at someone, or shake your head.`

/** Werewolf-style games lynch; storyteller scripts execute. */
export const lynches = (voting: Script['voting']) => voting === 'plurality' || voting === 'majority'

/**
 * Votes needed to put someone on the block. Storyteller scripts ('threshold'): at least half
 * the living players. Werewolf ('plurality'): any votes; the most votes wins.
 */
export function votesNeeded(players: Player[], voting: Script['voting'] = 'threshold'): number {
  if (voting === 'plurality') return 1
  const living = players.filter((p) => !p.dead).length
  // A majority is more than half; the storyteller threshold is half (rounded up).
  if (voting === 'majority') return Math.floor(living / 2) + 1
  return Math.ceil(living / 2)
}

/**
 * Who is about to be executed today: the nominee with the most votes, if that is
 * at least votesNeeded and nobody else has the same number (a tie means nobody).
 */
export function onTheBlock(
  today: Nomination[],
  needed: number,
): { nomineeId: string | null; votes: number; tied: boolean } {
  let best: Nomination | null = null
  let tied = false
  for (const n of today) {
    const votes = n.voterIds.length
    if (votes < needed) continue
    if (!best || votes > best.voterIds.length) {
      best = n
      tied = false
    } else if (votes === best.voterIds.length) {
      tied = true
    }
  }
  if (!best || tied) return { nomineeId: null, votes: best?.voterIds.length ?? 0, tied }
  return { nomineeId: best.nomineeId, votes: best.voterIds.length, tied: false }
}

/** Living players always vote; dead ones only with an unused ghost vote (or the one already spent here). */
export function canVote(player: Player, nomination: Nomination, ghostVotes: boolean): boolean {
  if (!player.dead) return true
  if (!ghostVotes) return false
  return !player.ghostVoteUsed || nomination.voterIds.includes(player.id)
}

/**
 * The votes that count. A sober Butler may only vote if their Master (the player with
 * their "Master" token) votes too; otherwise the Butler's vote doesn't count. A drunk or
 * poisoned Butler has no ability, so their vote counts normally.
 */
export function countedVoters(nomination: Nomination, players: Player[], script: Script): { counted: string[]; ignored: { voterId: string; reason: string }[] } {
  const ignored: { voterId: string; reason: string }[] = []
  for (const voterId of nomination.voterIds) {
    const voter = players.find((p) => p.id === voterId)
    const role = script.roles.find((r) => r.id === voter?.roleId)
    if (!voter || role?.targetToken?.label !== 'Master') continue
    if (isImpaired(voter, role.id, { script, players })) continue
    const master = players.find((p) => p.tokens.some((t) => t.label === 'Master' && t.roleId === role.id))
    if (master && !nomination.voterIds.includes(master.id)) {
      ignored.push({ voterId, reason: `The ${role.name} voted without their Master` })
    }
  }
  return { counted: nomination.voterIds.filter((v) => !ignored.some((x) => x.voterId === v)), ignored }
}
