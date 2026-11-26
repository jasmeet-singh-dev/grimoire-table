import type { Player, Role, Script } from '../types'
import type { HowToRun } from '../types'

export interface TokenToPlace {
  label: string // as the character's reminders spell it ("Grandchild"), else as the guide does
  roleId: string
  roleName: string
  onPlayer?: string // it goes on this player (their own Mad token): one click places it
}

/**
 * Tokens the How to Run says go on a player before the first night (the Grandmother's
 * a second reminder…), for characters in play, that no player has yet.
 */
export function setupTokensToPlace(script: Script, players: Player[], guideFor: (name: string) => HowToRun | null | undefined): TokenToPlace[] {
  const placed = new Set(players.flatMap((p) => p.tokens.map((t) => t.label.toLowerCase())))
  const inPlay = script.roles.filter((r: Role) => players.some((p) => p.roleId === r.id))
  const fromGuides = inPlay.flatMap((role) =>
    (guideFor(role.name)?.setupTokens ?? [])
      .map((t) => role.reminders?.find((r) => r.toLowerCase() === t.toLowerCase()) ?? t.charAt(0) + t.slice(1).toLowerCase())
      .filter((label) => !placed.has(label.toLowerCase()))
      .map((label): TokenToPlace => ({ label, roleId: role.id, roleName: role.name })),
  )
  // Mad about themselves (characters mad about their own character): a Mad token on that player.
  const mad = players.flatMap((p) => {
    const role = inPlay.find((r) => r.id === p.roleId && r.madness === 'self')
    if (!role || p.tokens.some((t) => t.label === 'Mad' && t.roleId === role.id)) return []
    return [{ label: 'Mad', roleId: role.id, roleName: role.name, onPlayer: p.id }]
  })
  return [...fromGuides.filter((t) => !mad.some((m) => m.roleId === t.roleId && m.label.toLowerCase() === t.label.toLowerCase())), ...mad]
}
