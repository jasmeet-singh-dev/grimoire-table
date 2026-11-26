import type { Player, Role, Script } from '../types'

// An effect lasts only while the ability that made it works: when the Poisoner dies, loses
// their ability or stops being the Poisoner, the player they poisoned is healthy again (and
// the same for the Sailor's Drunk, the Philosopher's Drunk, the Monk's Safe…).

/** Reminder labels that are an ongoing effect of the ability that placed them. */
const EFFECTS = new Set(['poisoned', 'drunk', 'safe', 'protected', 'cursed', 'mad', 'survives execution', 'cannot die', 'master'])

/** Is this token an ongoing effect of its source character's ability? */
function isEffectToken(label: string, source: Role | undefined): boolean {
  if (!source) return false
  const own = source.targetToken
  if (own && own.label === label) return own.until !== 'never' // a lasting record (the Seer's Seen) stays
  return EFFECTS.has(label.toLowerCase())
}

/** Does someone still have this character's ability, working (alive, not "No ability")? */
function abilityActive(roleId: string, players: Player[]): boolean {
  return players.some((p) => !p.dead
    && (p.roleId === roleId || p.tokens.some((t) => t.label === 'Gained ability' && t.roleId === roleId))
    && !p.tokens.some((t) => t.label === 'No ability' && t.roleId === p.roleId))
}

/** The players with every effect whose source ability has ended taken off. */
export function endLostEffects(players: Player[], script: Script): Player[] {
  let changed = false
  const active = new Map<string, boolean>()
  const isActive = (id: string) => {
    if (!active.has(id)) active.set(id, abilityActive(id, players))
    return active.get(id)!
  }
  const next = players.map((p) => {
    const tokens = p.tokens.filter((t) => {
      if (!t.roleId) return true // a token typed by hand
      const source = script.roles.find((r) => r.id === t.roleId)
      return !isEffectToken(t.label, source) || isActive(t.roleId)
    })
    if (tokens.length === p.tokens.length) return p
    changed = true
    return { ...p, tokens }
  })
  return changed ? next : players
}

/** Effect labels a drunk or poisoned character's pick doesn't put on anyone. */
export function pickHasNoEffect(label: string): boolean {
  return EFFECTS.has(label.toLowerCase()) && label.toLowerCase() !== 'master'
}
