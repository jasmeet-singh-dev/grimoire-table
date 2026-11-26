import type { NightLine, Role } from '../types'

// Characters as an imported script names them: their team, and ids in one form. The known
// characters themselves (names, teams, reminders, ability text) are in src/data/clocktower.

export type CharacterTeam = 'townsfolk' | 'outsider' | 'minion' | 'demon' | 'traveller'

export interface KnownCharacter {
  name: string
  team: CharacterTeam
  reminders: string[]
  ability?: string
}

/** Turns "Lone Wolf", "lone_wolf" or "lone-wolf" into "lonewolf". */
export function normalizeCharacterId(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** A character as an edition's sheet gives it: name, team, ability, reminders, night and rules. */
export interface EditionCharacter {
  name: string
  team: Exclude<CharacterTeam, 'traveller'>
  ability: string
  reminders?: string[]
  firstNight?: number
  otherNight?: number
  firstNightLines?: NightLine[]
  otherNightLines?: NightLine[]
  rules?: Partial<Role>
}

