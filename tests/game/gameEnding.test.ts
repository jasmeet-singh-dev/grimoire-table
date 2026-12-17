import { expect, it } from 'vitest'
import { mafiaScript, werewolfScript } from '../../src/data/scripts'
import { publicState } from '../../src/game/publicState'
import type { Player } from '../../src/types'

const seat = (id: string, name: string, roleId: string, extra: Partial<Player> = {}): Player => ({
  id, name, roleId, shownRoleId: null, alignment: null, dead: false, ghostVoteUsed: false, note: '', tokens: [], ...extra,
})
const players = [seat('a', 'Ana', 'werewolf'), seat('b', 'Ben', 'seer'), seat('c', '', 'villager', { dead: true })]
const at = (winner: 'good' | 'evil' | null, script = werewolfScript) =>
  publicState({ script, players, phase: { kind: 'day', number: 3 }, nominations: [], executions: [], winner })

it('says nothing of who was who until the Storyteller says who won', () => {
  expect(at(null).ending).toBeNull()
  expect(JSON.stringify(at(null))).not.toMatch(/"side"|"character"/)
})

it('then tells everyone the result in the game’s own words, and every true character', () => {
  const end = at('evil').ending!
  expect(end.title).toBe('The Werewolves win!')
  expect(end.seats).toEqual([
    { seat: 1, name: 'Ana', character: 'Werewolf', side: 'evil' },
    { seat: 2, name: 'Ben', character: 'Seer', side: 'good' },
    { seat: 3, name: 'Player 3', character: 'Villager', side: 'good' },
  ])
  expect(at('good').ending!.title).toBe('The Villagers win!')
  expect(at('good', mafiaScript).ending!.title).toBe('The Town wins!')
})
