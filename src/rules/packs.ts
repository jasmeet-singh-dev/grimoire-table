import { normalizeCharacterId } from '../data/characters'
import type { Role } from '../types'
import type { Program } from './language'

// The characters' programs, from whatever packs are here (packs/<name>/programs.json).
// The storyteller pack is private: in the public copy there is none, every lookup finds
// nothing, and the grimoire runs those characters by their settings and the Storyteller.
// Werewolf and Mafia have packs of their own (folk games, public).
//
// Each script reads its own game's pack: the same id can mean different characters (the
// a Werewolf Witch is not every game's Witch).

const FILES = import.meta.glob<Record<string, Program>>('../../packs/*/programs.json', { eager: true, import: 'default' })

const PACKS = new Map<string, Map<string, Program>>()
for (const [file, programs] of Object.entries(FILES)) {
  const name = file.split('/').at(-2)!
  PACKS.set(name, new Map(Object.entries(programs).map(([id, p]) => [normalizeCharacterId(id), p])))
}

export const PACK_NAMES = [...PACKS.keys()]

/** The pack a script's characters come from: a game's own (Werewolf, Mafia), else the storyteller pack. */
export function packFor(scriptId: string): string {
  return PACKS.has(scriptId) && scriptId !== 'clocktower' ? scriptId : 'clocktower'
}

/** A character's program: its own (a reader's, a homebrew's), else its game's pack; null if none. */
export function programOf(role: Pick<Role, 'id'> & { program?: Program }, scriptId = 'clocktower'): Program | null {
  return role.program ?? PACKS.get(packFor(scriptId))?.get(normalizeCharacterId(role.id)) ?? null
}
