import { describe, expect, it } from 'vitest'
import { compile } from '../../src/rules/compile'
import { readAbility } from '../../src/rules/reader'

// Everyday Storyteller wording (made up here, not from any game's text) that the reader must
// understand: other ways to say "each night except the first", "choose a player", "they die".
const read = (text: string) => {
  const c = compile(readAbility(text).program)
  return { first: c.wakes.first, other: c.wakes.other, picks: c.rules.nightTargets ?? 0, kills: !!c.rules.kills, info: c.rules.nightInfo }
}

describe('everyday wording', () => {
  it('"every night except the first", "point at", and a kill in the next sentence', () => {
    expect(read('Every night except the first, point at a player. That player dies.')).toMatchObject({ first: false, other: true, picks: 1, kills: true })
  })

  it('"pick someone" and "the Storyteller tells you if they are evil"', () => {
    expect(read('Each night, pick someone: the Storyteller tells you if they are evil.')).toMatchObject({ first: true, other: true, picks: 1, info: 'is-evil' })
  })

  it('"select 2 players", and "choose a character" is not a player pick', () => {
    expect(read('Each night*, select 2 players: they die.')).toMatchObject({ picks: 2, kills: true })
    expect(read('Once per game, at night, choose a character: they are drunk.').picks).toBe(0)
  })

  it('"pick a player to kill" and "pick another player"', () => {
    expect(read('On every night but the first, pick a player to kill.')).toMatchObject({ first: false, other: true, picks: 1, kills: true })
    const another = compile(readAbility('On every night but the first, pick another player: the Demon cannot kill them tonight.').program)
    expect(another).toMatchObject({ wakes: { first: false, other: true }, rules: { nightTargets: 1, notSelf: true } })
    expect(another.rules.kills).toBeUndefined()
  })

  it('a death that is not their pick stays with the Storyteller', () => {
    expect(read('When you die, the Demon dies too.').kills).toBe(false)
    expect(read('Each night, point at a player. If you are evil, they die.')).toMatchObject({ picks: 1 })
  })
})
