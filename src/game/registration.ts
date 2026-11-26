import type { Player, Script } from '../types'
import { playerAlignment } from './alignment'

// How a player registers to other characters' abilities. Normally that is their real
// character, but a Recluse may register as evil (a Minion or the Demon) and a Spy as
// good (a Townsfolk), as the storyteller decides (the seat panel's "Registers as").

const teamOf = (script: Script, p: Player) => script.roles.find((r) => r.id === p.roleId)?.teamId

export function registersEvil(p: Player, script: Script): boolean {
  if (p.registersAs === 'good') return false
  if (p.registersAs === 'minion' || p.registersAs === 'demon') return true
  return playerAlignment(p, script) === 'evil'
}

export function registersDemon(p: Player, script: Script): boolean {
  if (p.registersAs) return p.registersAs === 'demon'
  return teamOf(script, p) === 'demons'
}

export function registersMinion(p: Player, script: Script): boolean {
  if (p.registersAs) return p.registersAs === 'minion'
  return teamOf(script, p) === 'minions'
}

/** A real Townsfolk, or a Spy registering as good. (The Drunk is an Outsider.) */
export function registersTownsfolk(p: Player, script: Script): boolean {
  if (p.registersAs === 'good') return teamOf(script, p) !== 'outsiders'
  if (p.registersAs) return false
  return teamOf(script, p) === 'townsfolk'
}

