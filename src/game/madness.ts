import type { NightAction } from '../store/gameStore'
import type { Player, Script } from '../types'

export interface MadPlayer {
  playerId: string
  source: string // the character that made them mad (or that they are)
  about: string // what they must be mad about, in plain words
}

/**
 * Who must be "mad" today, and about what: every player with a Mad token. A character's
 * chosen character, or a second player, is read from the night's picks.
 */
export function madnessToWatch(script: Script, players: Player[], log: NightAction[]): MadPlayer[] {
  const name = (id: string) => {
    const i = players.findIndex((p) => p.id === id)
    return i < 0 ? '?' : players[i].name || `Player ${i + 1}`
  }
  return players.flatMap((p) =>
    p.tokens
      .filter((t) => t.label === 'Mad')
      .map((t) => {
        const source = script.roles.find((r) => r.id === t.roleId)
        const last = [...log].filter((a) => a.stepId === t.roleId && a.targetIds.includes(p.id)).sort((a, b) => b.night - a.night)[0]
        let about = source?.ability ?? 'what the Storyteller told them'
        if (source?.madness === 'pick' && last?.shownRoleId) {
          about = `that they are the ${script.roles.find((r) => r.id === last.shownRoleId)?.name ?? '?'}, or might be executed`
        } else if (source?.pickLabels && last && last.targetIds.length > 1) {
          about = `that ${name(last.targetIds[1])} is evil, or one or both might die`
        } else if (source?.madness === 'self' && p.roleId === source.id) {
          about = source.ability ?? about
        }
        return { playerId: p.id, source: source?.name ?? 'Madness', about }
      }),
  )
}
