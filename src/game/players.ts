import type { Player } from '../types'

/** The name to show for a seat: the typed name, or "Player 3". */
export function displayName(players: Player[], playerId: string): string {
  const index = players.findIndex((p) => p.id === playerId)
  if (index < 0) return 'Unknown player'
  return players[index].name || `Player ${index + 1}`
}
