import type { Player, Role, Script } from '../types'
import { playerAlignment } from './alignment'

// What a player who sees the grimoire is shown.

/** One reminder in the shown grimoire: every token and effect a player has, in words. */
export interface ShownReminder {
  label: string // in full: "Poisoned (Poisoner)"
  short?: string // on the token, next to its character's icon: "Poisoned"
  role?: Role // the character it comes from (its icon), if any
  side?: 'good' | 'evil' | 'other'
}

/**
 * Everything on a player in the grimoire, as a player looking at it would see it: what
 * the Drunk thinks they are, every reminder token, a changed alignment, and the ghost vote
 * of the dead. The storyteller's notes are not included: they are not part of the grimoire.
 */
export function shownReminders(player: Player, script: Script, mayorId?: string | null): ShownReminder[] {
  const roleOf = (id: string | null) => script.roles.find((r) => r.id === id)
  const sideOf = (role?: Role) => script.teams.find((t) => t.id === role?.teamId)?.alignment
  const out: ShownReminder[] = []
  if (mayorId && mayorId === player.id) out.push({ label: 'The elected Mayor: their vote counts twice', short: '🎖 Mayor' })
  const thinks = roleOf(player.shownRoleId)
  if (thinks) out.push({ label: `Thinks they are the ${thinks.name}`, short: `Thinks: ${thinks.name}`, role: thinks, side: sideOf(thinks) })
  for (const t of player.tokens) {
    const source = roleOf(t.roleId)
    out.push({ label: source && !t.label.includes(source.name) ? `${t.label} (${source.name})` : t.label, short: t.label, role: source, side: sideOf(source) })
  }
  const real = playerAlignment(player, script)
  const team = sideOf(roleOf(player.roleId))
  if (real && team && real !== team) out.push({ label: `Now ${real}`, side: real })
  if (player.dead && script.ghostVotes) out.push({ label: player.ghostVoteUsed ? 'Ghost vote used' : 'Has a ghost vote' })
  return out
}

/** Characters whose ability lets them see the grimoire. */
export function seesGrimoire(role: Role): boolean {
  return /\b(see|sees|look at)\b[^.]*\bgrimoire\b/i.test(role.ability ?? '')
}
