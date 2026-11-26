import { describe, expect, it } from 'vitest'
import BLOCKS from '../../src/rules/blocks.json'
import { APP, compile, describe as say } from '../../src/rules/compile'
import { CONDITION_KINDS, GROUP_KINDS, WHEN_KINDS, WHO_KINDS, WHO_OPTION_KINDS } from '../../src/rules/language'
import type { Program } from '../../src/rules/language'

// The app's language (language.ts, compile.ts) and the shared list of blocks (blocks.json,
// also read by the Python engine) name exactly the same parts.

const keys = (o: object) => Object.keys(o).sort()

describe('one language for the app and the Python engine', () => {
  it('names the same parts in every slot', () => {
    expect(keys(BLOCKS.when)).toEqual([...WHEN_KINDS].sort())
    expect(keys(BLOCKS.if)).toEqual([...CONDITION_KINDS].sort())
    expect(keys(BLOCKS.who)).toEqual([...WHO_KINDS].sort())
    expect(keys(BLOCKS.whoOptions)).toEqual([...WHO_OPTION_KINDS].sort())
    expect(keys(BLOCKS.learn.group)).toEqual([...GROUP_KINDS].sort())
  })

  it('the app knows what to do with every effect: run it, or hand it to the Storyteller', () => {
    expect(keys(APP)).toEqual(keys(BLOCKS.do))
  })

  it('every block says what it means, and every moment and effect can be said', () => {
    const tables = [BLOCKS.when, BLOCKS.if, BLOCKS.who, BLOCKS.do] as Record<string, { means: string; say?: unknown }>[]
    for (const t of tables) for (const [k, b] of Object.entries(t)) {
      expect(b.means.length, k).toBeGreaterThan(10)
      expect(b.say, k).toBeTruthy()
    }
  })

  it('writes a block the app cannot run yet as a note for the Storyteller', () => {
    const saint: Program = [{ when: { dies: 'executed' }, do: [{ win: 'other-team' }] }]
    expect(compile(saint).byHand).toEqual([{ kind: 'win-or-lose', note: 'When they die by execution: their team loses.', later: true }])
    const oracle: Program = [{ when: { night: 'other' }, do: [{ learn: { ask: 'count', of: { dead: true, evil: true } } }] }]
    expect(say(oracle[0])).toBe('Each night except the first: they learn how many players are in the group (dead, evil).')
    const mayor: Program = [{ when: { dusk: true }, if: [{ aliveExactly: 3 }, { noExecutionToday: true }], do: [{ win: 'own-team' }] }]
    expect(say(mayor[0])).toBe('At dusk, if exactly 3 players are alive, if nobody was executed today: their team wins.')
  })
})
