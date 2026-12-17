import { playerAlignment } from '../game/alignment'
import { publicState, type PublicState } from '../game/publicState'
import type { Nomination } from '../game/voting'
import type { Phase } from '../game/phase'
import type { Player, Script } from '../types'
import type { PrivateView } from './protocol'

/**
 * What each joined player's device may show: the public view, and their own seat and the
 * character they BELIEVE they are (a Drunk sees their Townsfolk, a Lunatic their Demon).
 * `seats` maps a joined player to a seat (a player of the game).
 */
export function playerViews(input: {
  script: Script
  players: Player[]
  phase: Phase
  nominations: Nomination[]
  executions: { day: number; playerId: string | null }[]
  winner?: 'good' | 'evil' | null
  seats: Record<string, string>
}): { public: PublicState; private: Record<string, PrivateView> } {
  const { script, players, seats } = input
  const side = (teamId: string): 'good' | 'evil' | 'other' => script.teams.find((t) => t.id === teamId)?.alignment ?? 'other'
  const priv: Record<string, PrivateView> = {}
  for (const [joinedId, seatPlayerId] of Object.entries(seats)) {
    const index = players.findIndex((p) => p.id === seatPlayerId)
    const p = players[index]
    if (!p) continue
    const thinks = script.roles.find((r) => r.id === (p.shownRoleId ?? p.roleId))
    const believed = p.shownRoleId ? side(thinks?.teamId ?? '') : playerAlignment(p, script)
    priv[joinedId] = {
      seat: index + 1,
      character: thinks
        ? { name: thinks.name, team: script.teams.find((t) => t.id === thinks.teamId)?.label ?? '', side: believed ?? side(thinks.teamId), ...(thinks.ability && { ability: thinks.ability }), ...(thinks.image && { image: (believed === 'evil' && thinks.imageEvil) || thinks.image }) }
        : null,
    }
  }
  return { public: publicState(input), private: priv }
}
