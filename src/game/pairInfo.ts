import type { Player, Role, Script } from '../types'
import { registersMinion, registersTownsfolk } from './registration'

// Pair-info characters: the storyteller shows a character token
// and points at two players, one of whom has that character.

export interface PairCheck {
  /** Players who really have a character of the team (the true answers), not the holder. */
  candidates: Player[]
  /** Is the shown token true for one of the two chosen players? null until all are set. */
  correct: boolean | null
  /** No one of that team is in play (the Librarian then learns "zero"). */
  none: boolean
}

const roleOf = (script: Script, p: Player) => script.roles.find((r) => r.id === p.roleId)

export function checkPair(script: Script, players: Player[], info: Role, holderIds: string[], targetIds: string[], shownRoleId: string | undefined): PairCheck {
  // Who counts: the real team, or how a Recluse/Spy registers (a Recluse may show as a Minion).
  const fits = (p: Player) =>
    info.pairTeam === 'minions' ? registersMinion(p, script)
      : info.pairTeam === 'townsfolk' ? registersTownsfolk(p, script)
        : roleOf(script, p)?.teamId === info.pairTeam
  const candidates = players.filter((p) => !holderIds.includes(p.id) && fits(p))
  // True if one of the two has that character, or registers as that kind of character
  // (a Recluse registering as a Minion makes any Minion token true for the Investigator).
  const shownTeam = script.roles.find((r) => r.id === shownRoleId)?.teamId
  const matches = (p: Player | undefined) =>
    !!p && (p.roleId === shownRoleId || (shownTeam === info.pairTeam && roleOf(script, p)?.teamId !== info.pairTeam && fits(p)))
  const correct = shownRoleId && targetIds.length === 2 ? targetIds.some((id) => matches(players.find((p) => p.id === id))) : null
  return { candidates, correct, none: candidates.length === 0 }
}

/** A true pair: one real player of the team plus one other, in random order, and their token. */
export function suggestPair(
  script: Script,
  players: Player[],
  info: Role,
  holderIds: string[],
  random = Math.random,
): { targetIds: string[]; shownRoleId: string } | null {
  const { candidates } = checkPair(script, players, info, holderIds, [], undefined)
  if (candidates.length === 0) return null
  const right = candidates[Math.floor(random() * candidates.length)]
  const others = players.filter((p) => p.id !== right.id && !holderIds.includes(p.id))
  if (others.length === 0) return null
  const wrong = others[Math.floor(random() * others.length)]
  const targetIds = random() < 0.5 ? [right.id, wrong.id] : [wrong.id, right.id]
  // A Recluse registering as a Minion is shown as some Minion's token, not as the Recluse.
  const real = script.roles.find((r) => r.id === right.roleId)
  const ofTeam = script.roles.filter((r) => r.teamId === info.pairTeam)
  const shownRoleId = real && real.teamId === info.pairTeam ? real.id : (ofTeam[Math.floor(random() * ofTeam.length)]?.id ?? right.roleId!)
  return { targetIds, shownRoleId }
}

/**
 * Puts the character's reminders on the pair, as the night sheet says: its first
 * reminder ("Townsfolk", "Outsider", "Minion") on the player who has the shown
 * character, "Wrong" on the other. With false information, box 1 gets the first.
 */
export function placePairReminders(script: Script, players: Player[], info: Role, targetIds: string[], shownRoleId: string | undefined): Player[] {
  const labels = info.reminders ?? []
  const cleared = players.map((p) => {
    const tokens = p.tokens.filter((t) => !(t.roleId === info.id && labels.includes(t.label)))
    return tokens.length === p.tokens.length ? p : { ...p, tokens }
  })
  if (labels.length < 2 || targetIds.length !== 2 || !shownRoleId) return cleared
  const holderIds = players.filter((p) => p.roleId === info.id || p.shownRoleId === info.id).map((p) => p.id)
  const check = checkPair(script, players, info, holderIds, targetIds, shownRoleId)
  const right = check.correct ? targetIds.findIndex((id) => checkPair(script, players, info, holderIds, [id, id], shownRoleId).correct) : 0
  const label = (id: string) => (id === targetIds[right] ? labels[0] : labels[1])
  return cleared.map((p) =>
    targetIds.includes(p.id) ? { ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: label(p.id), roleId: info.id }] } : p,
  )
}

/**
 * False information for a drunk or poisoned pair-info character:
 * a character token of the right type and two players, neither of whom has it.
 * Prefers a character that is in play (so it sounds believable). Null if impossible.
 */
export function suggestFalsePair(
  script: Script,
  players: Player[],
  info: Role,
  holderIds: string[],
  random = Math.random,
): { targetIds: string[]; shownRoleId: string } | null {
  const others = players.filter((p) => !holderIds.includes(p.id))
  const ofTeam = script.roles.filter((r) => r.teamId === info.pairTeam)
  const inPlay = ofTeam.filter((r) => players.some((p) => p.roleId === r.id && !holderIds.includes(p.id)))
  const tokens = [...inPlay, ...ofTeam.filter((r) => !inPlay.includes(r))]
  for (const token of tokens.length ? [tokens[Math.floor(random() * Math.min(tokens.length, Math.max(1, inPlay.length)))], ...tokens] : []) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const pool = [...others]
      const a = pool.splice(Math.floor(random() * pool.length), 1)[0]
      const b = pool[Math.floor(random() * pool.length)]
      if (!a || !b) return null
      const targetIds = [a.id, b.id]
      if (checkPair(script, players, info, holderIds, targetIds, token.id).correct === false) return { targetIds, shownRoleId: token.id }
    }
  }
  return null
}
