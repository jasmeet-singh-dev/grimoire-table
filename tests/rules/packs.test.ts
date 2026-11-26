import { describe, expect, it } from 'vitest'
import MAFIA from '../../packs/mafia/programs.json'
import WEREWOLF from '../../packs/werewolf/programs.json'
import { checkProgram } from '../../src/rules/check'
import { PACK_NAMES, packFor, programOf } from '../../src/rules/packs'

// Werewolf and Mafia in the rule language (public packs), and each script reading its own
// game's pack: the same id can be a different character in another game.

describe('the Werewolf and Mafia packs', () => {
  it.each([['werewolf', WEREWOLF], ['mafia', MAFIA]] as const)('every %s program is well formed', (_name, pack) => {
    expect(Object.entries(pack).filter(([, p]) => checkProgram(p).length)).toEqual([])
  })

  it('each script reads its own pack', () => {
    expect(packFor('werewolf')).toBe('werewolf')
    expect(packFor('mafia')).toBe('mafia')
    expect(packFor('trouble-brewing')).toBe('clocktower')
    expect(programOf({ id: 'witch' }, 'werewolf')).toEqual(WEREWOLF.witch)
    expect(programOf({ id: 'godfather' }, 'mafia')).toEqual(MAFIA.godfather)
    if (PACK_NAMES.includes('clocktower')) expect(programOf({ id: 'witch' }, 'sects-and-violets')).not.toEqual(WEREWOLF.witch)
  })
})
