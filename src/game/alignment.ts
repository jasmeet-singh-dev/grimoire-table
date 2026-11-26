import type { Alignment, Player, Script } from '../types'

/** The side a player is on: your override if you set one, otherwise their character's team. */
export function playerAlignment(player: Player, script: Script): Alignment | null {
  if (player.alignment) return player.alignment
  const role = script.roles.find((r) => r.id === player.roleId)
  return script.teams.find((t) => t.id === role?.teamId)?.alignment ?? null
}
